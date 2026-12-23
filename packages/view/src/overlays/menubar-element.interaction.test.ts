// Documented interactions of the menubar, driven with real input in each engine.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { defineMenu } from './menu-element.js';
import { defineMenubar } from './menubar-element.js';

beforeAll(() => {
  defineMenu();
  defineMenubar();
});
afterEach(async () => {
  document.body.replaceChildren();
  // Park the pointer: an item opening under a resting pointer takes the highlight.
  const corner = document.createElement('div');
  document.body.append(corner);
  corner.style.cssText = 'position:fixed;right:0;bottom:0;width:4px;height:4px';
  await userEvent.hover(corner);
  corner.remove();
});

function mount(dir = 'ltr') {
  const chosen = vi.fn();
  document.body.innerHTML = `<sb-menubar dir="${dir}" aria-label="Document">
    <button type="button" data-menubar-item>File</button><div data-menu-content>
      <button type="button" data-menu-item>New</button>
      <button type="button" data-menu-item>Recent</button><div data-menu-content><button type="button" data-menu-item>Budget</button></div>
    </div>
    <button type="button" data-menubar-item>Edit</button><div data-menu-content>
      <button type="button" data-menu-item>Undo</button>
      <button type="button" data-menu-item>Redo</button>
    </div>
  </sb-menubar>`;
  const [file, edit] = [...document.querySelectorAll<HTMLElement>('[data-menubar-item]')];
  const item = (label: string): HTMLElement =>
    [...document.querySelectorAll<HTMLElement>('[data-menu-item]')].find((element) =>
      element.textContent!.trim().startsWith(label)
    )!;
  item('New').addEventListener('click', () => chosen('New'));
  const focused = (element: Element): Promise<void> =>
    vi.waitFor(() => expect(document.activeElement).toBe(element));
  const open = (element: HTMLElement, value: boolean): Promise<void> =>
    vi.waitFor(() => expect(element.getAttribute('aria-expanded')).toBe(String(value)));
  return { file: file!, edit: edit!, item, chosen, focused, open };
}

describe('menubar with real input', () => {
  it('arrows, Home and End move between menubar items', async () => {
    const { file, edit, focused } = mount();
    file.focus();
    await userEvent.keyboard('{ArrowRight}');
    await focused(edit);
    await userEvent.keyboard('{ArrowRight}');
    await focused(file);
    await userEvent.keyboard('{End}');
    await focused(edit);
    await userEvent.keyboard('{Home}');
    await focused(file);
    expect(edit.tabIndex).toBe(-1);
  });

  it('swaps the horizontal arrows in right-to-left', async () => {
    const { file, edit, focused } = mount('rtl');
    file.focus();
    await userEvent.keyboard('{ArrowLeft}');
    await focused(edit);
  });

  it.each(['{Enter}', ' '])('%j on a button that owns a submenu opens it once', async (key) => {
    const { file, item, focused, open } = mount();
    file.focus();
    await userEvent.keyboard(key);
    await focused(item('New'));
    await userEvent.keyboard('{ArrowDown}');
    await focused(item('Recent'));
    await userEvent.keyboard(key);
    await focused(item('Budget'));
    await open(item('Recent'), true);
    await open(file, true);
  });

  it('opens a menu and a submenu from the keyboard, and Escape steps back out', async () => {
    const { file, item, focused, open } = mount();
    file.focus();
    await userEvent.keyboard('{Enter}');
    await focused(item('New'));
    await userEvent.keyboard('{ArrowDown}{ArrowRight}');
    await focused(item('Budget'));
    await userEvent.keyboard('{ArrowLeft}');
    await focused(item('Recent'));
    await userEvent.keyboard('{Escape}');
    await focused(file);
    await open(file, false);
  });

  it('Arrow Up opens on the last item, and Arrow Right moves to the next menu', async () => {
    const { file, edit, item, focused, open } = mount();
    edit.focus();
    await userEvent.keyboard('{ArrowUp}');
    await focused(item('Redo'));
    await userEvent.keyboard('{ArrowRight}');
    await open(file, true);
    await focused(item('New'));
  });

  it('a click opens a menu and a click on an item runs it and closes', async () => {
    const { file, item, chosen, open } = mount();
    await userEvent.click(file);
    await open(file, true);
    await userEvent.click(item('New'));
    await open(file, false);
    expect(chosen).toHaveBeenCalledExactlyOnceWith('New');
  });

  it.each([' ', '{ArrowDown}'])('%j opens a menu on its first item', async (key) => {
    const { file, item, focused } = mount();
    file.focus();
    await userEvent.keyboard(key);
    await focused(item('New'));
  });

  it('typing and Home and End move within a menu, stopping at the ends', async () => {
    const { edit, item, focused } = mount();
    edit.focus();
    await userEvent.keyboard('{Enter}');
    await focused(item('Undo'));
    await userEvent.keyboard('r');
    await focused(item('Redo'));
    await userEvent.keyboard('{ArrowDown}');
    await focused(item('Redo'));
    await userEvent.keyboard('{Home}');
    await focused(item('Undo'));
    await userEvent.keyboard('{ArrowUp}');
    await focused(item('Undo'));
    await userEvent.keyboard('{End}');
    await focused(item('Redo'));
  });

  it('a disabled item does nothing from the keyboard or the pointer', async () => {
    const { edit, item, chosen, focused, open } = mount();
    const redo = item('Redo');
    redo.setAttribute('aria-disabled', 'true');
    redo.addEventListener('click', () => chosen('Redo'));
    edit.focus();
    await userEvent.keyboard('{ArrowUp}');
    await focused(redo);
    await userEvent.keyboard('{Enter} ');
    await userEvent.click(redo, { force: true });
    await open(edit, true);
    expect(chosen).not.toHaveBeenCalled();
  });

  it('swaps the submenu arrows in right-to-left', async () => {
    const { file, item, focused } = mount('rtl');
    file.focus();
    await userEvent.keyboard('{Enter}');
    await focused(item('New'));
    await userEvent.keyboard('{ArrowDown}{ArrowLeft}');
    await focused(item('Budget'));
    await userEvent.keyboard('{ArrowRight}');
    await focused(item('Recent'));
  });

  it('a press on a separator or padding keeps focus in the menus, so the keys still work', async () => {
    const { file, item, focused, open } = mount();
    const submenu = item('Recent').nextElementSibling as HTMLElement;
    item('New').insertAdjacentHTML('afterend', '<hr style="height:10px">');
    submenu.style.padding = '20px';
    await userEvent.click(file);
    await focused(item('New'));
    await userEvent.click(document.querySelector('hr')!);
    expect(document.activeElement).toBe(item('New'));
    await userEvent.keyboard('{ArrowDown}{ArrowRight}');
    await focused(item('Budget'));
    await userEvent.click(submenu, { position: { x: 5, y: 5 } });
    expect(document.activeElement).toBe(item('Budget'));
    await userEvent.keyboard('{Escape}');
    await focused(item('Recent'));
    await open(file, true);
  });

  it('a press on a control or a nested menu in a popup still reaches it', async () => {
    const { file, item, focused } = mount();
    item('New').insertAdjacentHTML(
      'afterend',
      `<input aria-label="Filter"><div class="shadow"></div><p contenteditable>Note</p>
      <sb-menu><button type="button" data-menu-trigger>More</button><div data-menu-content>
        <button type="button" data-menu-item>Inner</button><hr style="height:10px"></div></sb-menu>`
    );
    const shadow = document.querySelector('.shadow')!.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<input aria-label="Shadow">';
    await userEvent.click(file);
    await focused(item('New'));
    for (const selector of ['input', '[contenteditable]']) {
      const control = document.querySelector(selector)!;
      await userEvent.click(control);
      await focused(control);
    }
    await userEvent.click(shadow.querySelector('input')!);
    await vi.waitFor(() => expect(shadow.activeElement).toBe(shadow.querySelector('input')));
    await userEvent.click(document.querySelector('[data-menu-trigger]')!);
    await focused(item('Inner'));
    await userEvent.click(document.querySelector('hr')!);
    expect(document.activeElement).toBe(item('Inner'));
  });

  // The nested trigger's keydown bubbles on to the menubar, which must not act on it a second time.
  it.each([
    ['{ArrowDown}', 'Inner'],
    ['{ArrowUp}', 'Last'],
    ['{Enter}', 'Inner'],
    [' ', 'Inner'],
  ])('%j on a nested menu trigger is that menu’s key alone', async (key, expected) => {
    const { file, item, chosen, focused, open } = mount();
    item('New').insertAdjacentHTML(
      'afterend',
      `<sb-menu><button type="button" data-menu-trigger>More</button><div data-menu-content>
        <button type="button" data-menu-item>Inner</button>
        <button type="button" data-menu-item>Last</button></div></sb-menu>`
    );
    file.focus();
    await userEvent.keyboard('{Enter}');
    await focused(item('New'));
    document.querySelector<HTMLElement>('[data-menu-trigger]')!.focus();
    await userEvent.keyboard(key);
    await focused(item(expected));
    await open(file, true);
    expect(item('New').hasAttribute('data-highlighted')).toBe(true);
    expect(chosen).not.toHaveBeenCalled();
  });

  it('is one tab stop, and Tab closes the open menu and moves on', async () => {
    const { file, edit, item, focused, open } = mount();
    const bar = file.parentElement!;
    const before = document.createElement('input');
    const after = document.createElement('input');
    bar.before(before);
    bar.after(after);
    before.focus();
    await userEvent.tab();
    await focused(file);
    await userEvent.tab();
    await focused(after);
    await userEvent.tab({ shift: true });
    await focused(file);
    await userEvent.keyboard('{ArrowRight}{Enter}');
    await focused(item('Undo'));
    await userEvent.tab();
    await open(edit, false);
    await focused(after);
  });
});
