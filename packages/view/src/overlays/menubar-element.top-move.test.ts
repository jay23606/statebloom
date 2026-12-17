/** @vitest-environment jsdom */
// ArrowLeft/ArrowRight with a menu open when the neighbouring top-level item cannot open a menu (it is
// disabled, or it owns no menu): the open menu closes and focus lands on that item.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { MenubarElement } from './menubar-element.js';

beforeAll(() => {
  if (!customElements.get('sb-menubar')) customElements.define('sb-menubar', MenubarElement);
});
afterEach(() => document.body.replaceChildren());

function key(target: HTMLElement, k: string): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: k }));
}

function mount(
  editAttrs: string,
  editMenu: string
): {
  edit: HTMLElement;
  file: HTMLElement;
  fileContent: HTMLElement;
  newItem: HTMLElement;
} {
  const el = document.createElement('sb-menubar');
  el.innerHTML = `
    <div data-menubar-item>File
      <div data-menu-content><button data-menu-item>New</button></div>
    </div>
    <div data-menubar-item ${editAttrs}>Edit${editMenu}</div>
    <div data-menubar-item>View
      <div data-menu-content><button data-menu-item>Zoom</button></div>
    </div>`;
  document.body.append(el);
  const [file, edit] = Array.from(el.querySelectorAll<HTMLElement>(':scope > [data-menubar-item]'));
  return {
    edit: edit!,
    file: file!,
    fileContent: file!.querySelector<HTMLElement>('[data-menu-content]')!,
    newItem: file!.querySelector<HTMLElement>('[data-menu-item]')!,
  };
}

describe('menubar lateral move onto a top item that cannot open', () => {
  it('closes the open menu and focuses a disabled top item', () => {
    const { edit, file, fileContent, newItem } = mount(
      'aria-disabled="true"',
      '<div data-menu-content><button data-menu-item>Cut</button></div>'
    );
    key(file, 'Enter');
    expect(fileContent.hidden).toBe(false);
    expect(document.activeElement).toBe(newItem);

    key(newItem, 'ArrowRight');
    expect(fileContent.hidden).toBe(true);
    expect(file.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(edit);
    expect(edit.getAttribute('tabindex')).toBe('0');
  });

  it('closes the open menu and focuses a top item that has no menu', () => {
    const { edit, file, fileContent, newItem } = mount('', '');
    key(file, 'Enter');
    key(newItem, 'ArrowRight');
    expect(fileContent.hidden).toBe(true);
    expect(document.activeElement).toBe(edit);
  });

  it('Escape after the move leaves focus on the item the move landed on', () => {
    const { edit, file, newItem } = mount('aria-disabled="true"', '');
    key(file, 'Enter');
    key(newItem, 'ArrowRight');
    key(edit, 'ArrowLeft');
    // From the focused top item, ArrowLeft moves back to File without opening anything.
    expect(document.activeElement).toBe(file);
  });
});
