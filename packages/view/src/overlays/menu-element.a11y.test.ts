/** @vitest-environment jsdom */
// a11y coverage for MenuElement, with plain DOM assertions: menu-button ARIA, the roving-tabindex
// keyboard model (open/highlight/activate/dismiss), outside-click and activate close.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { MenuElement } from './menu-element.js';

beforeAll(() => {
  if (!customElements.get('sb-menu')) {
    customElements.define('sb-menu', MenuElement);
  }
});

afterEach(() => {
  document.body.replaceChildren();
});

interface Mounted {
  content: HTMLElement;
  items: HTMLButtonElement[];
  onSelect: ReturnType<typeof vi.fn>;
  trigger: HTMLButtonElement;
}

function mount(labels: string[] = ['Rename', 'Duplicate', 'Delete']): Mounted {
  const el = document.createElement('sb-menu');
  const trigger = document.createElement('button');
  trigger.dataset.menuTrigger = '';
  trigger.textContent = 'Actions';
  const content = document.createElement('div');
  content.dataset.menuContent = '';
  const onSelect = vi.fn();
  const items = labels.map((label) => {
    const item = document.createElement('button');
    item.dataset.menuItem = '';
    item.textContent = label;
    item.addEventListener('click', () => onSelect(label));
    content.append(item);
    return item;
  });
  el.append(trigger, content);
  document.body.append(el);
  return { content, items, onSelect, trigger };
}

interface MountedWithDisabled extends Mounted {
  disabledItem: HTMLButtonElement;
}

// A separate mount helper (rather than a disabled row in the default `mount()` above) so the tests
// above, several of which assert exact item counts/positions (e.g. "ArrowUp on the trigger opens to
// the last item" landing on `items[2]`), are unaffected by a trailing disabled row. Modelled on
// `context-menu-element.a11y.test.ts`'s own `mount()`, which always appends one.
function mountWithDisabledItem(
  labels: string[] = ['Rename', 'Duplicate', 'Delete']
): MountedWithDisabled {
  const el = document.createElement('sb-menu');
  const trigger = document.createElement('button');
  trigger.dataset.menuTrigger = '';
  trigger.textContent = 'Actions';
  const content = document.createElement('div');
  content.dataset.menuContent = '';
  const onSelect = vi.fn();
  const items = labels.map((label) => {
    const item = document.createElement('button');
    item.dataset.menuItem = '';
    item.textContent = label;
    item.addEventListener('click', () => onSelect(label));
    content.append(item);
    return item;
  });
  // A disabled row carries `aria-disabled`, never the native `disabled` attribute. Appended to
  // `content` before the element connects (below) so `connectedCallback`'s role/tabindex-assignment
  // loop over `this.items()` picks it up like any other item.
  const disabledItem = document.createElement('button');
  disabledItem.dataset.menuItem = '';
  disabledItem.setAttribute('aria-disabled', 'true');
  disabledItem.textContent = 'Archive (unavailable)';
  disabledItem.addEventListener('click', () => onSelect('Archive'));
  content.append(disabledItem);
  el.append(trigger, content);
  document.body.append(el);
  return { content, disabledItem, items, onSelect, trigger };
}

describe('MenuElement a11y', () => {
  it('wires menu-button ARIA and menuitem roles, starts closed', () => {
    const { content, items, trigger } = mount();
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(trigger.getAttribute('aria-controls')).toBe(content.id);
    expect(content.getAttribute('role')).toBe('menu');
    expect(content.hidden).toBe(true);
    for (const item of items) expect(item.getAttribute('role')).toBe('menuitem');
  });

  it('opens on trigger click and focuses/highlights the first item', () => {
    const { content, items, trigger } = mount();
    trigger.click();
    expect(content.hidden).toBe(false);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(content.getAttribute('data-state')).toBe('open');
    expect(document.activeElement).toBe(items[0]);
    expect(items[0]!.hasAttribute('data-highlighted')).toBe(true);
    expect(items[0]!.getAttribute('tabindex')).toBe('0');
    expect(items[1]!.getAttribute('tabindex')).toBe('-1');
  });

  it('ArrowUp on the trigger opens to the last item', () => {
    const { items, trigger } = mount();
    trigger.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowUp' }));
    expect(document.activeElement).toBe(items[2]);
    expect(items[2]!.hasAttribute('data-highlighted')).toBe(true);
  });

  it('moves the roving highlight with ArrowDown/ArrowUp/Home/End (clamped)', () => {
    const { content, items, trigger } = mount();
    trigger.click(); // opens on item 0
    const key = (k: string): void =>
      void content.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: k }));

    key('ArrowDown');
    expect(document.activeElement).toBe(items[1]);
    key('ArrowUp');
    key('ArrowUp'); // clamps at the top
    expect(document.activeElement).toBe(items[0]);
    key('End');
    expect(document.activeElement).toBe(items[2]);
    key('ArrowDown'); // clamps at the bottom
    expect(document.activeElement).toBe(items[2]);
    key('Home');
    expect(document.activeElement).toBe(items[0]);
  });

  it('moves the highlight to the item under the pointer on hover', () => {
    const { content, items, trigger } = mount();
    trigger.click(); // opens highlighted on item 0
    expect(items[0]!.hasAttribute('data-highlighted')).toBe(true);

    // Hovering the last item highlights it and moves the roving tabindex/focus, so a subsequent
    // ArrowDown continues from the hovered row rather than a stale keyboard position.
    items[2]!.dispatchEvent(new Event('pointerover', { bubbles: true }));
    expect(items[2]!.hasAttribute('data-highlighted')).toBe(true);
    expect(items[0]!.hasAttribute('data-highlighted')).toBe(false);
    expect(items[2]!.getAttribute('tabindex')).toBe('0');
    expect(document.activeElement).toBe(items[2]);

    // A pointerover bubbling up from an item's descendant still resolves to that item.
    const child = document.createElement('span');
    items[1]!.append(child);
    child.dispatchEvent(new Event('pointerover', { bubbles: true }));
    expect(items[1]!.hasAttribute('data-highlighted')).toBe(true);
    expect(items[2]!.hasAttribute('data-highlighted')).toBe(false);

    // Content chrome that is not an item (e.g. a separator) leaves the current highlight intact.
    content.dispatchEvent(new Event('pointerover', { bubbles: true }));
    expect(items[1]!.hasAttribute('data-highlighted')).toBe(true);
  });

  it('activates the highlighted item on Enter, then closes and restores focus to the trigger', () => {
    const { content, onSelect, trigger } = mount();
    trigger.click();
    content.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowDown' }));
    content.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }));
    expect(onSelect).toHaveBeenCalledWith('Duplicate');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
  });

  it('closes on Escape and restores focus to the trigger', () => {
    const { content, trigger } = mount();
    trigger.click();
    content.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }));
    expect(content.hidden).toBe(true);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
  });

  it('closes on an outside pointer press without stealing focus back', () => {
    const { content, trigger } = mount();
    const outside = document.createElement('button');
    document.body.append(outside);
    trigger.click();
    expect(content.hidden).toBe(false);
    outside.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(content.hidden).toBe(true);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    // Outside close must not move focus back to the trigger.
    expect(document.activeElement).not.toBe(trigger);
  });

  it('closes after activating an item with a pointer click', () => {
    const { items, onSelect, trigger } = mount();
    trigger.click();
    items[2]?.click();
    expect(onSelect).toHaveBeenCalledWith('Delete');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  // A disconnect while open (e.g. a lit-html reorder, which is a disconnect+reconnect) must not leave
  // the private `open` flag stale `true` against the freshly-reset-closed DOM `connectedCallback`
  // produces, or the first post-reconnect trigger click would run the close path (a visual no-op)
  // instead of opening.
  it('opens on the first trigger click after a disconnect while open (reconnect resync)', () => {
    const { content, items, trigger } = mount();
    const el = trigger.closest('sb-menu') as HTMLElement;

    trigger.click();
    expect(content.hidden).toBe(false);

    el.remove(); // disconnect while open: fires disconnectedCallback
    document.body.append(el); // reconnect: fires connectedCallback, re-inits DOM to closed

    trigger.click();
    expect(content.hidden).toBe(false);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(items[0]);
  });

  // A disabled item must not activate via Enter/Space or pointer click. Same contract as
  // `context-menu-element.a11y.test.ts`'s disabled-item test.
  it('a disabled item exposes aria-disabled (not the native attribute), stays navigable, and never activates', () => {
    const { content, disabledItem, items, onSelect, trigger } = mountWithDisabledItem();
    trigger.click(); // opens on item 0
    expect(disabledItem.getAttribute('aria-disabled')).toBe('true');
    expect(disabledItem.hasAttribute('disabled')).toBe(false);
    expect(disabledItem.getAttribute('role')).toBe('menuitem');

    // Keyboard: navigate onto the disabled row and press Enter: no activation, menu stays open.
    for (let i = 0; i < items.length; i += 1) {
      content.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowDown' }));
    }
    expect(document.activeElement).toBe(disabledItem);
    content.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }));
    expect(onSelect).not.toHaveBeenCalled();
    expect(content.hidden).toBe(false);

    // Pointer: a direct click on the disabled item must not run its own handler or close the menu.
    disabledItem.click();
    expect(onSelect).not.toHaveBeenCalled();
    expect(content.hidden).toBe(false);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
  });

  // Arrow-key navigation must still be able to reach the disabled row and highlight it: APG permits
  // (and the sibling command-element.ts/context-menu-element.ts choose) keeping a disabled item in
  // the roving-tabindex sequence so its existence stays discoverable, rather than skipping it.
  it('arrow-key navigation still highlights a disabled item (not skipped, per APG/sibling precedent)', () => {
    const { content, disabledItem, trigger } = mountWithDisabledItem();
    trigger.click();
    content.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'End' }));
    expect(document.activeElement).toBe(disabledItem);
    expect(disabledItem.hasAttribute('data-highlighted')).toBe(true);
    expect(disabledItem.getAttribute('tabindex')).toBe('0');
  });
});
