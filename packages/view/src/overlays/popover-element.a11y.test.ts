/** @vitest-environment jsdom */
// a11y coverage for PopoverElement, with plain DOM assertions (`@testing-library/dom` is not a
// dependency of this package): aria wiring, click/Escape/outside dismissal, initial focus.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { PopoverElement } from './popover-element.js';

beforeAll(() => {
  if (!customElements.get('sb-popover')) {
    customElements.define('sb-popover', PopoverElement);
  }
});

afterEach(() => {
  document.body.replaceChildren();
});

function mount(): { content: HTMLElement; trigger: HTMLButtonElement } {
  const el = document.createElement('sb-popover');
  const trigger = document.createElement('button');
  trigger.dataset.popoverTrigger = '';
  trigger.textContent = 'Explain';
  const content = document.createElement('div');
  content.dataset.popoverContent = '';
  content.textContent = 'why this signal';
  el.append(trigger, content);
  document.body.append(el);
  return { content, trigger };
}

describe('PopoverElement a11y', () => {
  it('wires aria-controls / aria-expanded and starts closed', () => {
    const { content, trigger } = mount();
    expect(trigger.getAttribute('aria-controls')).toBe(content.id);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(trigger.getAttribute('aria-haspopup')).toBe('dialog');
    expect(content.hidden).toBe(true);
  });

  it('opens on trigger click and closes on a second click', () => {
    const { content, trigger } = mount();
    trigger.click();
    expect(content.hidden).toBe(false);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    trigger.click();
    expect(content.hidden).toBe(true);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('closes on Escape and restores focus to the trigger', () => {
    const { content, trigger } = mount();
    trigger.focus();
    trigger.click();
    expect(content.hidden).toBe(false);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(content.hidden).toBe(true);
    expect(document.activeElement).toBe(trigger);
  });

  // Escape is scoped to the topmost layer and to focus that belongs to this popover.
  describe('Escape scoping', () => {
    const escape = (): KeyboardEvent => {
      const event = new KeyboardEvent('keydown', {
        bubbles: true,
        cancelable: true,
        key: 'Escape',
      });
      document.dispatchEvent(event);
      return event;
    };

    it('leaves an unrelated focused input and the open popover alone', () => {
      const { content, trigger } = mount();
      const input = document.createElement('input');
      document.body.append(input);
      trigger.click();
      input.focus();

      const event = escape();

      expect(content.hidden).toBe(false);
      expect(document.activeElement).toBe(input);
      expect(event.defaultPrevented).toBe(false);
    });

    it('does not close together with an inner dialog that handled Escape', () => {
      const { content, trigger } = mount();
      const dialog = document.createElement('dialog');
      const field = document.createElement('input');
      dialog.append(field);
      document.body.append(dialog);
      trigger.click();
      field.focus();

      // Focus is in the dialog: the popover must not act, whatever the dialog does.
      escape();
      expect(content.hidden).toBe(false);

      // Even with focus on the trigger, an Escape an inner layer already handled is ignored.
      trigger.focus();
      const handled = new KeyboardEvent('keydown', { cancelable: true, key: 'Escape' });
      handled.preventDefault();
      document.dispatchEvent(handled);
      expect(content.hidden).toBe(false);
    });

    it('closes, claims the key and returns focus when focus is inside the content', () => {
      const el = document.createElement('sb-popover');
      const trigger = document.createElement('button');
      trigger.dataset.popoverTrigger = '';
      const content = document.createElement('div');
      content.dataset.popoverContent = '';
      const field = document.createElement('input');
      content.append(field);
      el.append(trigger, content);
      document.body.append(el);
      trigger.click();
      expect(document.activeElement).toBe(field);

      const event = escape();

      expect(content.hidden).toBe(true);
      expect(document.activeElement).toBe(trigger);
      expect(event.defaultPrevented).toBe(true);
    });
  });

  it('closes on an outside pointer press', () => {
    const { content } = mount();
    const outside = document.createElement('button');
    document.body.append(outside);
    (document.querySelector('[data-popover-trigger]') as HTMLButtonElement).click();
    expect(content.hidden).toBe(false);
    outside.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect(content.hidden).toBe(true);
  });

  it('stays open when pressing inside the content', () => {
    const { content } = mount();
    (document.querySelector('[data-popover-trigger]') as HTMLButtonElement).click();
    content.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect(content.hidden).toBe(false);
  });

  // A disconnect while open (e.g. a lit-html reorder, which is a disconnect+reconnect) must not leave
  // the private `open` flag stale `true` against the freshly-reset-closed DOM `connectedCallback`
  // produces, or the first post-reconnect click would run the close path (a visual no-op) instead of
  // opening.
  it('opens on the first click after a disconnect while open (reconnect resync)', () => {
    const { content, trigger } = mount();
    const el = trigger.closest('sb-popover') as HTMLElement;

    trigger.click();
    expect(content.hidden).toBe(false);

    el.remove(); // disconnect while open: fires disconnectedCallback
    document.body.append(el); // reconnect: fires connectedCallback, re-inits DOM to closed

    trigger.click();
    expect(content.hidden).toBe(false);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
  });

  // PopoverElement is non-modal (see the class JSDoc): unlike OverlayElement it must not trap
  // Tab-cycling, but it moves focus to the first focusable element inside the content on open;
  // content with nothing focusable (plain explanatory text) leaves focus wherever it already was.
  describe('initial focus on open', () => {
    it('moves focus to the first focusable element inside the content', () => {
      const el = document.createElement('sb-popover');
      const trigger = document.createElement('button');
      trigger.dataset.popoverTrigger = '';
      const content = document.createElement('div');
      content.dataset.popoverContent = '';
      const link = document.createElement('a');
      link.href = '#';
      link.textContent = 'Learn more';
      const secondLink = document.createElement('a');
      secondLink.href = '#';
      content.append(link, secondLink);
      el.append(trigger, content);
      document.body.append(el);

      trigger.click();
      expect(content.hidden).toBe(false);
      expect(document.activeElement).toBe(link);
    });

    it('leaves focus in place when the content has no focusable element', () => {
      const { trigger, content } = mount();
      trigger.focus();
      trigger.click();
      expect(content.hidden).toBe(false);
      expect(document.activeElement).toBe(trigger);
    });
  });

  // Declarative `popovertarget` as a progressive enhancement over the imperative click-listener path,
  // gated on `'command' in HTMLButtonElement.prototype` (the fallback tracked by Baseline
  // `newly` since 2025-12-12 for the Invoker Commands API that check probes; see
  // scripts/baseline-fallback-expiries.tsv and ADR-0011). jsdom 29 implements neither `command`/
  // `commandfor` nor the Popover API's `showPopover`/`toggle` event (`'command' in
  // HTMLButtonElement.prototype` is `false` in this environment, so every other test in this file
  // exercises the fallback branch). The declarative branch is reached here only by monkey-patching
  // `HTMLButtonElement.prototype` so the feature-detect observes support, and the browser's native
  // `toggle` event (which a real browser fires whether the state change came from a `popovertarget`
  // click, a keyboard activation, or a script-driven `showPopover()`/`hidePopover()` call) is
  // simulated by dispatching a plain `Event` named `toggle` with a `newState` property attached.
  // `ToggleEvent` is not a jsdom global either, but nothing here reads the event's prototype, only
  // `event.newState`.
  //
  // Real-browser behavior was checked in Chromium via Playwright: (a) a real browser's `toggle` event
  // fires for any triggering mechanism, and (b) attaching both a `commandfor`/`popovertarget`
  // attribute and a `click`-listener-driven imperative toggle on the same trigger causes a same-tick
  // double-toggle (open-then-immediately-closed), which is why the declarative branch attaches no
  // `click` listener for open/close.
  describe('declarative popovertarget progressive enhancement', () => {
    const patchCommandSupport = (): void => {
      Object.defineProperty(HTMLButtonElement.prototype, 'command', {
        configurable: true,
        value: '',
      });
    };
    const unpatchCommandSupport = (): void => {
      delete (HTMLButtonElement.prototype as { command?: unknown }).command;
    };

    afterEach(() => {
      unpatchCommandSupport();
    });

    function dispatchToggle(target: HTMLElement, newState: 'closed' | 'open'): void {
      const event = new Event('toggle');
      Object.defineProperty(event, 'newState', { value: newState });
      target.dispatchEvent(event);
    }

    it('feature-detects support and wires popovertarget instead of a click listener', () => {
      patchCommandSupport();
      const { content, trigger } = mount();
      expect(trigger.getAttribute('popovertarget')).toBe(content.id);
      // Double-toggle guard: a bare `click` (which a real browser also dispatches to listeners
      // alongside its native `popovertarget` default action) must not, by itself, change open state in
      // this branch, which shows no click listener drives open/close here. Only the browser's own
      // `toggle` event (simulated below) does.
      trigger.click();
      expect(content.hidden).toBe(true);
      expect(trigger.getAttribute('aria-expanded')).toBe('false');
    });

    it('still wires aria-controls/aria-haspopup by hand — the browser sets neither for popovertarget', () => {
      // In Chromium (real `command`/`popovertarget` support), aria-expanded, aria-controls,
      // aria-haspopup, aria-details and aria-owns all stay unset by the browser after a real click
      // opens the popover, so this element must write them.
      patchCommandSupport();
      const { content, trigger } = mount();
      expect(trigger.getAttribute('aria-controls')).toBe(content.id);
      expect(trigger.getAttribute('aria-haspopup')).toBe('dialog');
    });

    it('opens in response to the popover toggle event, from any triggering mechanism', () => {
      patchCommandSupport();
      const { content, trigger } = mount();
      dispatchToggle(content, 'open');
      expect(content.hidden).toBe(false);
      expect(trigger.getAttribute('aria-expanded')).toBe('true');
      expect(content.getAttribute('data-state')).toBe('open');
    });

    it('closes in response to the popover toggle event', () => {
      patchCommandSupport();
      const { content, trigger } = mount();
      dispatchToggle(content, 'open');
      expect(content.hidden).toBe(false);
      dispatchToggle(content, 'closed');
      expect(content.hidden).toBe(true);
      expect(trigger.getAttribute('aria-expanded')).toBe('false');
      expect(content.getAttribute('data-state')).toBe('closed');
    });

    it('moves focus to the first focusable element inside the content on the open transition', () => {
      patchCommandSupport();
      const el = document.createElement('sb-popover');
      const trigger = document.createElement('button');
      trigger.dataset.popoverTrigger = '';
      const content = document.createElement('div');
      content.dataset.popoverContent = '';
      const link = document.createElement('a');
      link.href = '#';
      link.textContent = 'Learn more';
      content.append(link);
      el.append(trigger, content);
      document.body.append(el);

      dispatchToggle(content, 'open');
      expect(document.activeElement).toBe(link);
    });

    it('closes on Escape via the same imperative hidePopover-then-applyOpenState path', () => {
      // Escape/outside-dismiss stay script-driven in both branches: a `manual`-state popover does not
      // natively light-dismiss on Escape or an outside click (the reason for `manual` over `auto`), so
      // this element owns dismissal regardless of how it opened.
      patchCommandSupport();
      const { content, trigger } = mount();
      trigger.focus();
      dispatchToggle(content, 'open');
      expect(content.hidden).toBe(false);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(content.hidden).toBe(true);
      expect(document.activeElement).toBe(trigger);
    });

    it('is keyboard-operable via native <button> + popovertarget semantics with zero click script', () => {
      // In a real Chromium browser (Playwright), Tab-focusing a `<button popovertarget="…">` and
      // pressing Enter opens the referenced popover with no click listener attached. jsdom cannot
      // execute that native activation (no `command`/`popovertarget` behavior implemented), so the
      // jsdom-checkable proxy for "keyboard operable" is that the trigger is a real, unmodified
      // `<button>` element carrying the declarative attribute: native button activation (mouse click,
      // Enter, Space, or assistive-technology activation) is what makes the browser run the popover's
      // default action, and nothing in this component suppresses or replaces that native semantics in
      // the declarative branch.
      patchCommandSupport();
      const { trigger } = mount();
      expect(trigger.tagName).toBe('BUTTON');
      expect(trigger.hasAttribute('popovertarget')).toBe(true);
      expect(trigger.hasAttribute('disabled')).toBe(false);
    });
  });

  // The imperative-path tests above run exclusively through the fallback branch in this jsdom
  // environment, since `'command' in HTMLButtonElement.prototype` is `false` here without the
  // monkey-patch; that is this suite's coverage of "declarative unsupported → imperative fallback".
  // This block adds an explicit keyboard-operability assertion on that same fallback path: a native
  // `<button>` dispatches the same `click` event for a mouse click or a keyboard Enter/Space
  // activation, so simulating the keyboard case is simulating a `click`.
  describe('imperative fallback keyboard operability', () => {
    it('toggles open on a keyboard-activated (Enter/Space) click event, not just a pointer click', () => {
      const { content, trigger } = mount();
      expect('command' in HTMLButtonElement.prototype).toBe(false);
      // A real <button>'s Enter/Space activation and a pointer click both dispatch the identical
      // `click` event; there is no separate "keyboard click" event type to construct, so this is
      // indistinguishable from the pointer-click tests above and asserted here as its own named case.
      trigger.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      expect(content.hidden).toBe(false);
      expect(trigger.getAttribute('aria-expanded')).toBe('true');
    });
  });
});
