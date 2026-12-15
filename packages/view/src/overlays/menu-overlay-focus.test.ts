/** @vitest-environment jsdom */
// The "… -> Edit -> form modal" flow. An item's click handler opens a modal; the overlay records
// `document.activeElement` as its focus-restore target at that moment. That must be the menu trigger,
// not the roving-focused menu item that is hidden the instant the menu closes (browsers refuse focus
// on `display:none`, so focus would fall to <body>). jsdom lets a hidden node take focus, so the
// assertions check the restored element is not inside hidden menu content and is the trigger.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ContextMenuElement } from './context-menu-element.js';
import { MenuElement } from './menu-element.js';
import { MenubarElement } from './menubar-element.js';
import { OverlayElement } from './overlay-element.js';

beforeAll(() => {
  if (!customElements.get('sb-menu')) customElements.define('sb-menu', MenuElement);
  if (!customElements.get('sb-context-menu'))
    customElements.define('sb-context-menu', ContextMenuElement);
  if (!customElements.get('sb-menubar')) customElements.define('sb-menubar', MenubarElement);
  if (!customElements.get('sb-overlay')) customElements.define('sb-overlay', OverlayElement);
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
});

afterEach(() => {
  document.body.replaceChildren();
});

/** Wires `#edit` so clicking it opens a modal, then returns the overlay's close button. */
function wireModal(root: HTMLElement): HTMLElement {
  const overlay = document.createElement('sb-overlay') as OverlayElement;
  document.body.append(overlay);
  root.querySelector('#edit')!.addEventListener('click', () => {
    const content = document.createElement('div');
    content.textContent = 'form';
    overlay.configuration = { content, onClose: () => {}, title: 'Edit' };
  });
  return overlay as HTMLElement;
}

function expectFocusOn(trigger: HTMLElement): void {
  const active = document.activeElement as HTMLElement;
  expect(active.closest('[hidden]')).toBeNull();
  expect(active).toBe(trigger);
}

describe('modal opened from a menu item restores focus to the menu trigger', () => {
  it('menu: focus returns to the trigger after the modal closes ', () => {
    const menu = document.createElement('sb-menu');
    menu.innerHTML = `<button data-menu-trigger id="t">Actions</button><div data-menu-content><button data-menu-item id="edit">Edit</button></div>`;
    document.body.append(menu);
    const overlay = wireModal(menu);
    const trigger = menu.querySelector<HTMLElement>('#t')!;
    let menuHiddenInHandler: boolean | null = null;
    menu.querySelector('#edit')!.addEventListener('click', () => {
      // AC2: the item's handler still runs while the menu is open.
      menuHiddenInHandler = menu.querySelector<HTMLElement>('[data-menu-content]')!.hidden === true;
    });
    trigger.click();
    menu.querySelector<HTMLElement>('#edit')!.click();
    expect(menuHiddenInHandler).toBe(false);
    overlay.querySelector<HTMLElement>('[data-overlay-close]')!.click();
    expectFocusOn(trigger);
  });

  it('context-menu: focus returns to the trigger after the modal closes', () => {
    const menu = document.createElement('sb-context-menu');
    menu.innerHTML = `<div data-context-menu-trigger id="t" tabindex="0">Row</div><div data-context-menu-content><button data-context-menu-item id="edit">Edit</button></div>`;
    document.body.append(menu);
    const overlay = wireModal(menu);
    const trigger = menu.querySelector<HTMLElement>('#t')!;
    trigger.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 5, clientY: 5 })
    );
    menu.querySelector<HTMLElement>('#edit')!.click();
    overlay.querySelector<HTMLElement>('[data-overlay-close]')!.click();
    expectFocusOn(trigger);
  });

  it('menubar: focus returns to the top-level item after the modal closes', () => {
    const bar = document.createElement('sb-menubar');
    bar.innerHTML = `<div data-menubar-item id="t">File<div data-menu-content><button data-menu-item id="edit">Edit</button></div></div>`;
    document.body.append(bar);
    const overlay = wireModal(bar);
    const trigger = bar.querySelector<HTMLElement>('#t')!;
    trigger.click();
    bar.querySelector<HTMLElement>('#edit')!.click();
    overlay.querySelector<HTMLElement>('[data-overlay-close]')!.click();
    expectFocusOn(trigger);
  });
});
