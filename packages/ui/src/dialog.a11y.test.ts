/** @vitest-environment jsdom */
// a11y coverage for the generic Dialog primitive. The behavior contract under test is split in two:
//
//   • What `OverlayElement` owns (focus trap + restore, Escape via the native `cancel` event, the
//     backdrop coordinate hit-test, `aria-labelledby`/`aria-describedby`) is re-asserted here,
//     through the `dialog()` seam: `dialog()` composes these behaviors rather than reimplementing
//     them, and this file proves the composition. The element's own suite
//     (`packages/view/src/overlays/overlay-element.a11y.test.ts`) covers them at the element level.
//   • What `dialog()` itself adds (the `role="dialog"` vs `role="alertdialog"` distinction, the
//     message/body/actions body shape, and the handle) is asserted only here.
//
// The `dialog()` role assertion is also a guard: `OverlayElement`'s `role` field must default to
// rendering no attribute at all (a native `<dialog>` opened with `showModal()` already exposes the
// implicit `dialog` role), so the element's other consumers render no explicit role.
import './test-setup.js';
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { html } from '@statebloom/view';
import type { OverlayConfiguration } from '@statebloom/view/overlays';
import { alertDialog, dialog, type DialogHandle, type DialogOptions } from './dialog.js';

afterEach(() => {
  document.body.replaceChildren();
});

const overlayOf = (): HTMLElement => document.body.querySelector<HTMLElement>('sb-overlay')!;
const dialogOf = (): HTMLDialogElement =>
  document.body.querySelector<HTMLDialogElement>('sb-overlay dialog')!;
const closeButtonOf = (): HTMLButtonElement =>
  document.body.querySelector<HTMLButtonElement>('[data-overlay-close]')!;

/** A dialog with a cancel/confirm footer — the canonical shape, and the one with enough focusables
 * for the Tab-wrap boundary assertions. */
function openConfirmShape(overrides: Partial<DialogOptions> = {}): {
  onCancel: ReturnType<typeof vi.fn>;
  onClose: ReturnType<typeof vi.fn>;
  onConfirm: ReturnType<typeof vi.fn>;
} {
  const onCancel = vi.fn();
  const onClose = vi.fn();
  const onConfirm = vi.fn();
  dialog({
    actions: [
      { label: 'Cancel', onSelect: onCancel, variant: 'outline' },
      {
        label: 'Remove',
        onSelect: onConfirm,
        testId: 'button.confirm',
        tone: 'destructive',
        variant: 'primary',
      },
    ],
    message: 'This cannot be undone.',
    onClose,
    testId: 'modal.confirm',
    title: 'Remove Member',
    ...overrides,
  });
  return { onCancel, onClose, onConfirm };
}

/** jsdom's default `getBoundingClientRect()` is all-zero, which the backdrop coordinate hit-test reads
 * as "the click was inside the dialog". Give the dialog a real rect so inside/outside is meaningful. */
function stubDialogRect(element: HTMLDialogElement): void {
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({
    bottom: 300,
    height: 200,
    left: 100,
    right: 300,
    toJSON: () => ({}),
    top: 100,
    width: 200,
    x: 100,
    y: 100,
  } as DOMRect);
}

describe('dialog() a11y', () => {
  it('renders an open, labelled native <dialog> carrying the supplied testId', () => {
    openConfirmShape();
    const element = dialogOf();
    const title = overlayOf().querySelector('h2')!;
    expect(element.hasAttribute('open')).toBe(true);
    expect(element.getAttribute('aria-labelledby')).toBe(title.id);
    expect(title.textContent).toContain('Remove Member');
    expect(element.getAttribute('data-testid')).toBe('modal.confirm');
  });

  // The `role` field on OverlayConfiguration must default to rendering nothing, so consumers that do
  // not set it render no role attribute. `<dialog>` + `showModal()` already maps to the implicit
  // `dialog` role, so an explicit attribute would be redundant.
  it('renders NO explicit role attribute — the native <dialog> implicit role stands', () => {
    openConfirmShape();
    expect(dialogOf().hasAttribute('role')).toBe(false);
  });

  it('renders the message as muted supporting copy inside the body stack', () => {
    openConfirmShape();
    const message = document.body.querySelector<HTMLElement>('[data-dialog-message]')!;
    expect(message.textContent).toContain('This cannot be undone.');
    expect(message.className).toContain('text-text-muted');
    // The message is body copy, not the dialog's accessible description; `description` is.
    expect(dialogOf().hasAttribute('aria-describedby')).toBe(false);
  });

  it('wires an explicit description as the dialog aria-describedby', () => {
    openConfirmShape({ description: 'Membership ends immediately.' });
    const element = dialogOf();
    const description = document.body.querySelector<HTMLElement>('[data-overlay-description]')!;
    expect(description.textContent).toContain('Membership ends immediately.');
    expect(element.getAttribute('aria-describedby')).toBe(description.id);
  });

  it('renders arbitrary body content between the message and the actions', () => {
    openConfirmShape({ body: html`<p data-body>Extra detail.</p>` });
    expect(document.body.querySelector('[data-body]')!.textContent).toContain('Extra detail.');
  });

  it('renders each action as a button and invokes its onSelect', () => {
    const { onCancel, onConfirm } = openConfirmShape();
    const confirm = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="button.confirm"]'
    )!;
    expect(confirm.textContent).toContain('Remove');
    confirm.click();
    expect(onConfirm).toHaveBeenCalledTimes(1);

    const cancel = [...document.body.querySelectorAll('button')].find(
      (candidate) => candidate.textContent?.trim() === 'Cancel'
    )!;
    cancel.click();
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('omits the actions row entirely when no actions are supplied', () => {
    const onClose = vi.fn();
    dialog({ message: 'Nothing to decide.', onClose, title: 'Notice' });
    expect(document.body.querySelector('[data-dialog-actions]')).toBeNull();
  });

  describe('Escape dismiss', () => {
    it('closes on the native dialog cancel (Escape) event', () => {
      const { onClose } = openConfirmShape();
      dialogOf().dispatchEvent(new Event('cancel'));
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('does not close on Escape when dismissable is false', () => {
      const { onClose } = openConfirmShape({ dismissable: false });
      // Cancelable, as the browser fires it while the page may still veto Escape.
      dialogOf().dispatchEvent(new Event('cancel', { cancelable: true }));
      expect(onClose).not.toHaveBeenCalled();
    });

    it('still closes via the explicit close control when dismissable is false', () => {
      const { onClose } = openConfirmShape({ dismissable: false });
      closeButtonOf().click();
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  // `event.target === dialog` is also true for a click on the dialog's own padding, so the element
  // hit-tests the click coordinates against the dialog's rect. `dialog()` composes the element's
  // backdrop handling rather than reimplementing it; asserting through the `dialog()` seam keeps a
  // reimplementation from silently breaking it.
  describe('backdrop dismissal (coordinate hit-test)', () => {
    it('closes on a click whose coordinates fall outside the dialog surface', () => {
      const { onClose } = openConfirmShape();
      const element = dialogOf();
      stubDialogRect(element);
      element.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 10, clientY: 10 }));
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('does NOT close on a click landing on the dialog’s own padding', () => {
      const { onClose } = openConfirmShape();
      const element = dialogOf();
      stubDialogRect(element);
      element.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 150, clientY: 150 }));
      expect(onClose).not.toHaveBeenCalled();
    });

    it('does not close on a genuine backdrop click when dismissable is false', () => {
      const { onClose } = openConfirmShape({ dismissable: false });
      const element = dialogOf();
      stubDialogRect(element);
      element.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 10, clientY: 10 }));
      expect(onClose).not.toHaveBeenCalled();
    });
  });

  describe('focus management', () => {
    it('moves focus inside the dialog on open', () => {
      openConfirmShape();
      expect(overlayOf().contains(document.activeElement)).toBe(true);
    });

    it('wraps Tab from the last focusable back to the first', () => {
      openConfirmShape();
      const element = dialogOf();
      const focusables = [...element.querySelectorAll<HTMLElement>('button, [tabindex="0"]')];
      const first = focusables[0]!;
      const last = focusables.at(-1)!;
      last.focus();
      expect(document.activeElement).toBe(last);
      last.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Tab' }));
      expect(document.activeElement).toBe(first);
    });

    it('wraps Shift+Tab from the first focusable back to the last', () => {
      openConfirmShape();
      const element = dialogOf();
      const focusables = [...element.querySelectorAll<HTMLElement>('button, [tabindex="0"]')];
      const first = focusables[0]!;
      const last = focusables.at(-1)!;
      first.focus();
      expect(document.activeElement).toBe(first);
      first.dispatchEvent(
        new KeyboardEvent('keydown', { bubbles: true, key: 'Tab', shiftKey: true })
      );
      expect(document.activeElement).toBe(last);
    });

    it('restores focus to the previously-focused element after close', () => {
      const trigger = document.createElement('button');
      document.body.append(trigger);
      trigger.focus();
      expect(document.activeElement).toBe(trigger);

      openConfirmShape();
      expect(overlayOf().contains(document.activeElement)).toBe(true);

      closeButtonOf().click();
      expect(document.activeElement).toBe(trigger);
    });

    it('focuses fallbackFocus when the element that opened the dialog has left the document', () => {
      const trigger = document.createElement('button');
      const nextRow = document.createElement('button');
      document.body.append(trigger, nextRow);
      trigger.focus();

      openConfirmShape({ fallbackFocus: () => nextRow });
      trigger.remove();
      closeButtonOf().click();
      expect(document.activeElement).toBe(nextRow);
    });
  });

  describe('the handle', () => {
    it('destroy() removes the element without firing onClose, and is idempotent', () => {
      const onClose = vi.fn();
      const handle = dialog({ onClose, title: 'Disposable' });
      expect(document.body.querySelector('sb-overlay')).not.toBeNull();
      handle.destroy();
      handle.destroy();
      expect(document.body.querySelector('sb-overlay')).toBeNull();
      expect(onClose).not.toHaveBeenCalled();
    });

    it('update() re-renders the merged options in place', () => {
      const onClose = vi.fn();
      const handle = dialog({ message: 'Before.', onClose, title: 'Editable' });
      handle.update({ message: 'After.', title: 'Edited' });
      expect(overlayOf().querySelector('h2')!.textContent).toContain('Edited');
      expect(
        document.body.querySelector<HTMLElement>('[data-dialog-message]')!.textContent
      ).toContain('After.');
    });

    it('update() after destroy() is a no-op', () => {
      const onClose = vi.fn();
      const handle = dialog({ onClose, title: 'Gone' });
      handle.destroy();
      handle.update({ title: 'Still gone' });
      expect(document.body.querySelector('sb-overlay')).toBeNull();
    });
  });
});

// `dialogActionButton` catches a rejecting or throwing `onSelect` and logs it via `console.error`,
// so a failure never becomes an unhandled rejection with no signal to the consumer.
describe('dialog() action onSelect rejection', () => {
  it('does not produce an unhandled rejection when onSelect rejects', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failure = new Error('save failed');
    dialog({
      actions: [{ label: 'Save', onSelect: () => Promise.reject(failure), variant: 'primary' }],
      onClose: vi.fn(),
      title: 'Rejects',
    });
    document.body.querySelector<HTMLButtonElement>('[data-dialog-actions] button')!.click();
    // If this promise were unhandled, vitest would fail this test (or the whole file) on the Node
    // unhandledRejection hook, so passing at all is part of what this test proves.
    await Promise.resolve();
    await Promise.resolve();
    expect(consoleError).toHaveBeenCalledWith('[dialogActionButton] onSelect rejected', failure);
    consoleError.mockRestore();
  });

  it('also catches a synchronous throw from onSelect', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failure = new Error('threw synchronously');
    dialog({
      actions: [
        {
          label: 'Save',
          onSelect: () => {
            throw failure;
          },
          variant: 'primary',
        },
      ],
      onClose: vi.fn(),
      title: 'Throws',
    });
    document.body.querySelector<HTMLButtonElement>('[data-dialog-actions] button')!.click();
    await Promise.resolve();
    await Promise.resolve();
    expect(consoleError).toHaveBeenCalledWith('[dialogActionButton] onSelect rejected', failure);
    consoleError.mockRestore();
  });

  it('leaves the dialog open and untouched on rejection — no user-facing behavior from the primitive', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    dialog({
      actions: [
        { label: 'Save', onSelect: () => Promise.reject(new Error('boom')), variant: 'primary' },
      ],
      onClose: vi.fn(),
      title: 'Rejects',
    });
    document.body.querySelector<HTMLButtonElement>('[data-dialog-actions] button')!.click();
    await Promise.resolve();
    await Promise.resolve();
    // `dialogActionButton` only guards against an unhandled rejection; it is not the caller's error
    // UI. The dialog itself stays exactly as it was before the click.
    expect(document.body.querySelector('sb-overlay')).not.toBeNull();
    expect(document.body.querySelector('dialog')!.hasAttribute('open')).toBe(true);
    consoleError.mockRestore();
  });

  // `openConfirmDialog`'s confirm action runs `close(); return onConfirm();` inside `onSelect`, and
  // the destroy must happen synchronously on the click's own tick, not deferred into the microtask
  // the `.catch` safety net adds. Wrapping the call (`.then(onSelect)`) instead of its result
  // (`Promise.resolve(onSelect())`) would fail this.
  it('calls onSelect synchronously while catching its rejection', () => {
    let handle: ReturnType<typeof dialog> | null = null;
    const onSelect = vi.fn((): Promise<void> => {
      handle?.destroy();
      return Promise.reject(new Error('boom, after destroy'));
    });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    handle = dialog({
      actions: [{ label: 'Confirm', onSelect, variant: 'primary' }],
      onClose: vi.fn(),
      title: 'Sync order',
    });
    document.body.querySelector<HTMLButtonElement>('[data-dialog-actions] button')!.click();
    expect(onSelect).toHaveBeenCalledTimes(1);
    // Destroyed synchronously, before this line runs: no await needed to observe it.
    expect(document.body.querySelector('sb-overlay')).toBeNull();
    consoleError.mockRestore();
  });
});

describe('alertDialog() a11y', () => {
  function openAlert(overrides: Partial<Omit<DialogOptions, 'description'>> = {}): {
    onClose: ReturnType<typeof vi.fn>;
  } {
    const onClose = vi.fn();
    alertDialog({
      actions: [{ label: 'OK', onSelect: () => {}, variant: 'primary' }],
      description: 'Your unsaved edits will be discarded.',
      onClose,
      testId: 'modal.alert',
      title: 'Discard changes?',
      ...overrides,
    });
    return { onClose };
  }

  // The destructive action comes first in the footer, so without `initialFocus` it would take focus
  // on open; `initialFocus` names the safe one by its `id`.
  it('starts on the action named by initialFocus, not on the destructive one before it', () => {
    openAlert({
      actions: [
        { label: 'Discard', onSelect: () => {}, tone: 'destructive' },
        { id: 'keep-editing', label: 'Keep editing', onSelect: () => {}, variant: 'primary' },
      ],
      initialFocus: 'keep-editing',
    });
    expect(document.activeElement).toBe(document.getElementById('keep-editing'));
  });

  it('falls back to the first action when initialFocus names no element in the dialog', () => {
    openAlert({
      actions: [
        { id: 'discard', label: 'Discard', onSelect: () => {}, tone: 'destructive' },
        { label: 'Keep editing', onSelect: () => {} },
      ],
      initialFocus: 'missing',
    });
    expect(document.activeElement).toBe(document.getElementById('discard'));
  });

  it('focuses an element passed as initialFocus, not the first Tab stop in the body', () => {
    const field = document.createElement('input');
    openAlert({ body: html`<input />${field}`, initialFocus: field });
    expect(document.activeElement).toBe(field);
  });

  // Type-level: `tsc` checks this. Property syntax, because a method signature would be compared
  // bivariantly and hide a narrower option type.
  it('returns a handle assignable to a host handle over OverlayConfiguration', () => {
    expectTypeOf<DialogHandle>().toExtend<{
      update: (partial: Partial<OverlayConfiguration>) => void;
    }>();
  });

  // WAI-ARIA APG: `alertdialog` is for a message that interrupts the user's workflow and requires a
  // response. Unlike `dialog()`, the role is explicit: no native element maps to it.
  it('renders role="alertdialog" on the native <dialog>', () => {
    openAlert();
    expect(dialogOf().getAttribute('role')).toBe('alertdialog');
  });

  // APG: an alertdialog's message should be referenced by `aria-describedby`. `AlertDialogOptions`
  // makes `description` required at the type level so this cannot be forgotten at a call site; this
  // is the runtime half of that guarantee.
  it('always exposes an accessible description via aria-describedby', () => {
    openAlert();
    const element = dialogOf();
    const description = document.body.querySelector<HTMLElement>('[data-overlay-description]')!;
    expect(description.textContent).toContain('Your unsaved edits will be discarded.');
    expect(element.getAttribute('aria-describedby')).toBe(description.id);
  });

  it('stays labelled, focus-trapped and Escape-dismissable like any other dialog', () => {
    const { onClose } = openAlert();
    const element = dialogOf();
    expect(element.getAttribute('aria-labelledby')).toBe(overlayOf().querySelector('h2')!.id);
    expect(overlayOf().contains(document.activeElement)).toBe(true);
    element.dispatchEvent(new Event('cancel'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // Deliberately not forced to `dismissable: false`; see packages/ui/DESIGN.md, "dialog.ts", for the argument.
  it('honours an explicit dismissable: false without making it the default', () => {
    const { onClose } = openAlert({ dismissable: false });
    dialogOf().dispatchEvent(new Event('cancel', { cancelable: true }));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('dialog() update() preserves in-progress content', () => {
  const actions = (loading: boolean) => [{ label: 'Save', loading, onSelect: () => {} }];

  it('setting loading on the Save action keeps the typed textarea node, value and focus', () => {
    const handle = dialog({
      actions: actions(false),
      body: html`<textarea data-draft></textarea>`,
      onClose: () => {},
      title: 'Rename',
    });
    const ta = document.querySelector<HTMLTextAreaElement>('[data-draft]')!;
    ta.focus();
    ta.value = 'half-typed note';
    expect(document.activeElement).toBe(ta);

    handle.update({ actions: actions(true) });

    const after = document.querySelector<HTMLTextAreaElement>('[data-draft]')!;
    expect(after).toBe(ta);
    expect(after.value).toBe('half-typed note');
    expect(document.activeElement).toBe(ta);
    expect(document.querySelector('[data-dialog-actions] button')!.getAttribute('aria-busy')).toBe(
      'true'
    );
  });

  it('update({ message }) changes only the message text', () => {
    const handle = dialog({
      body: html`<textarea data-draft></textarea>`,
      message: 'one',
      onClose: () => {},
      title: 'Rename',
    });
    const ta = document.querySelector('[data-draft]')!;
    const messageNode = document.querySelector('[data-dialog-message]')!;
    handle.update({ message: 'two' });
    expect(document.querySelector('[data-dialog-message]')).toBe(messageNode);
    expect(messageNode.textContent).toBe('two');
    expect(document.querySelector('[data-draft]')).toBe(ta);
  });
});

describe('dialog() actions can submit a form', () => {
  it('an action with type submit and form: id submits that form', () => {
    const onSubmit = vi.fn((e: Event) => e.preventDefault());
    const handle = dialog({
      actions: [{ form: 'edit-form', label: 'Save', onSelect: () => {}, type: 'submit' }],
      body: html`<form id="edit-form" @submit=${(e: Event) => onSubmit(e)}>
        <input name="t" />
      </form>`,
      onClose: () => {},
      title: 'Edit',
    });
    const save = document.querySelector<HTMLButtonElement>('[data-dialog-actions] button')!;
    expect(save.getAttribute('form')).toBe('edit-form');
    save.click();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    handle.destroy();
  });

  it('actions default to type="button"', () => {
    dialog({
      actions: [{ label: 'Cancel', onSelect: () => {} }],
      onClose: () => {},
      title: 'x',
    });
    expect(document.querySelector('[data-dialog-actions] button')!.getAttribute('type')).toBe(
      'button'
    );
  });
});
