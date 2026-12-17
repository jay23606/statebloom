// @vitest-environment happy-dom
// Rows matched to DOM by position (a plain `items.map`) keep the DOM of the rows before a removed row
// and re-point it at the next item, so row state the template does not overwrite on every render (an
// uncontrolled control, a nested stateful element) lands on the wrong item. The `key` option renders
// rows through `keyedRepeat`, so each row's DOM follows its item.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, freshTag, mountElement } from '@statebloom/testing';
import { html } from 'lit-html';
import { defineView } from '../define-view.js';
import { render } from '../render.js';
import { signal } from '../signals.js';
import { fieldArray, type FieldArrayOptions } from './field-array.js';

afterEach(cleanup);

interface Collaborator {
  readonly id: string;
  readonly name: string;
}

const alice: Collaborator = { id: 'alice', name: 'Alice' };
const bob: Collaborator = { id: 'bob', name: 'Bob' };

function mountContainer(): HTMLDivElement {
  const container = document.createElement('div');
  mountElement(container, { parent: document.body });
  return container;
}

function drawRows(
  container: HTMLElement,
  items: readonly Collaborator[],
  renderItem: FieldArrayOptions<Collaborator>['renderItem']
): void {
  render(
    fieldArray<Collaborator>({
      items,
      key: (item) => item.id,
      legend: 'Collaborators',
      onAdd: () => {},
      onRemove: () => {},
      renderItem,
    }),
    container
  );
}

describe('fieldArray — keyed rows', () => {
  it('removing the first row keeps the second row’s uncontrolled note on the second item', () => {
    const container = mountContainer();
    const renderItem = (item: Collaborator) =>
      html`<label>${item.name}<textarea name=${`note-${item.id}`}></textarea></label>`;
    drawRows(container, [alice, bob], renderItem);
    const [aliceNote, bobNote] = [...container.querySelectorAll('textarea')];
    aliceNote!.value = 'note typed for Alice';
    bobNote!.value = 'note typed for Bob';

    drawRows(container, [bob], renderItem);

    const remaining = container.querySelector('textarea')!;
    expect(remaining.getAttribute('name')).toBe('note-bob');
    expect(remaining.value).toBe('note typed for Bob');
  });

  it('removing the first row keeps a stateful row element’s draft with its own entity', () => {
    const tag = freshTag('sb-zz-collab-row');
    const saved: Array<{ draft: string; id: string }> = [];
    defineView({
      tag,
      props: { entity: '', initial: '' },
      state: ({ initial }) => ({ draft: signal(initial()) }),
      template: ({ draft }, { entity }) =>
        html`<input
            .value=${draft()}
            @input=${(event: Event) => draft.set((event.target as HTMLInputElement).value)}
          /><button @click=${() => saved.push({ draft: draft(), id: entity() })}>Save</button>`,
    });
    // The row tag is only known at run time, so the template strings are built by hand.
    const strings = Object.assign([`<${tag} .entity=`, ` .initial=`, `></${tag}>`], {
      raw: [`<${tag} .entity=`, ` .initial=`, `></${tag}>`],
    }) as unknown as TemplateStringsArray;
    const container = mountContainer();
    const renderItem = (item: Collaborator) => html(strings, item.id, item.name);
    drawRows(container, [alice, bob], renderItem);
    const aliceInput = container.querySelector('input')!;
    aliceInput.value = 'Alice (edited, unsaved)';
    aliceInput.dispatchEvent(new Event('input', { bubbles: true }));

    drawRows(container, [bob], renderItem);
    container.querySelector<HTMLButtonElement>(`${tag} button`)!.click();

    expect(saved).toEqual([{ draft: 'Bob', id: 'bob' }]);
  });

  it('a keyed row’s Remove button reports the row’s current index after an earlier row is removed', () => {
    const container = mountContainer();
    const onRemove = vi.fn();
    const draw = (items: readonly Collaborator[]): void => {
      render(
        fieldArray<Collaborator>({
          items,
          key: (item) => item.id,
          legend: 'Collaborators',
          onAdd: () => {},
          onRemove,
          renderItem: (item) => html`<span>${item.name}</span>`,
        }),
        container
      );
    };
    draw([alice, bob]);
    draw([bob]);

    const remove = container.querySelector<HTMLButtonElement>('button[aria-label]')!;
    expect(remove.getAttribute('aria-label')).toBe('Remove item 1');
    remove.click();
    expect(onRemove).toHaveBeenCalledWith(0);
  });
});

describe('fieldArray — focus follows the list', () => {
  /** A list the test owns: `onAdd`/`onRemove` change it and redraw, as a form's `updateDraft` does. */
  function mountList(initial: readonly Collaborator[], keyed: boolean) {
    const container = mountContainer();
    let items = initial;
    let added = 0;
    const draw = (): void => {
      render(
        fieldArray<Collaborator>({
          items,
          ...(keyed ? { key: (item: Collaborator) => item.id } : {}),
          legend: 'Collaborators',
          onAdd: () => {
            added += 1;
            items = [...items, { id: `new-${added}`, name: `New ${added}` }];
            draw();
          },
          onRemove: (index) => {
            items = items.filter((_item, i) => i !== index);
            draw();
          },
          renderItem: (item) =>
            html`<label
              >${item.name}<input name=${`name-${item.id}`} .value=${item.name}
            /></label>`,
        }),
        container
      );
    };
    draw();
    const removeButtons = (): HTMLButtonElement[] => [
      ...container.querySelectorAll<HTMLButtonElement>('[data-field-array-remove]'),
    ];
    const addButton = (): HTMLButtonElement =>
      container.querySelector<HTMLButtonElement>('[data-field-array-add]')!;
    return { addButton, container, removeButtons };
  }

  const settle = (): Promise<void> => Promise.resolve();

  it.each([true, false])(
    'Remove moves focus to the next row’s Remove button (keyed: %s)',
    async (keyed) => {
      const { removeButtons } = mountList([alice, bob, { id: 'cy', name: 'Cy' }], keyed);
      removeButtons()[1]!.focus();
      removeButtons()[1]!.click();
      await settle();
      const buttons = removeButtons();
      expect(buttons).toHaveLength(2);
      expect(document.activeElement).toBe(buttons[1]);
      expect(buttons[1]!.closest('[data-field-array-row]')!.textContent).toContain('Cy');
    }
  );

  it.each([true, false])(
    'removing the last row focuses the new last row’s Remove button (keyed: %s)',
    async (keyed) => {
      const { removeButtons } = mountList([alice, bob], keyed);
      removeButtons()[1]!.focus();
      removeButtons()[1]!.click();
      await settle();
      expect(document.activeElement).toBe(removeButtons()[0]);
    }
  );

  it('removing the only row focuses Add', async () => {
    const { addButton, removeButtons } = mountList([alice], true);
    removeButtons()[0]!.focus();
    removeButtons()[0]!.click();
    await settle();
    expect(document.activeElement).toBe(addButton());
  });

  it('Add focuses the first control of the new row', async () => {
    const { addButton, container } = mountList([alice], true);
    addButton().focus();
    addButton().click();
    await settle();
    const rows = container.querySelectorAll('[data-field-array-row]');
    expect(rows).toHaveLength(2);
    expect(document.activeElement).toBe(rows[1]!.querySelector('input'));
  });

  it('Add leaves focus alone when the caller did not append a row', async () => {
    const container = mountContainer();
    render(
      fieldArray<Collaborator>({
        items: [alice],
        key: (item) => item.id,
        legend: 'Collaborators',
        onAdd: () => {},
        onRemove: () => {},
        renderItem: (item) => html`<input name=${item.id} />`,
      }),
      container
    );
    const add = container.querySelector<HTMLButtonElement>('[data-field-array-add]')!;
    add.focus();
    add.click();
    await settle();
    expect(document.activeElement).toBe(add);
  });
});
