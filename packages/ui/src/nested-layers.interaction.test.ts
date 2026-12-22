// Documented interactions of layers nested in a dialog, driven with real input in each engine.
import './test-setup.js';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { html } from '@statebloom/view';
import { defineMenu, defineSelect } from '@statebloom/view/overlays';
import { dialog } from './dialog.js';

beforeAll(() => {
  defineMenu();
  defineSelect();
});
afterEach(() => document.body.replaceChildren());

describe('nested layers with real input', () => {
  it('Escape closes the open list or menu first, then the dialog', async () => {
    const onClose = vi.fn();
    const handle = dialog({
      title: 'Move task',
      onClose: () => {
        onClose();
        handle.destroy();
      },
      body: html`<sb-select>
          <sb-select-trigger aria-label="Folder">Choose</sb-select-trigger>
          <sb-select-content aria-label="Folder">
            <sb-select-item value="inbox">Inbox</sb-select-item>
          </sb-select-content>
        </sb-select>
        <sb-menu>
          <button type="button" data-menu-trigger>More</button>
          <div data-menu-content><button type="button" data-menu-item>Copy</button></div>
        </sb-menu>`,
    });
    for (const selector of ['sb-select-trigger', '[data-menu-trigger]']) {
      const trigger = document.querySelector<HTMLElement>(selector)!;
      const expanded = (value: string): Promise<void> =>
        vi.waitFor(() => expect(trigger.getAttribute('aria-expanded')).toBe(value));
      trigger.focus();
      await userEvent.keyboard('{Enter}');
      await expanded('true');
      await userEvent.keyboard('{Escape}');
      await expanded('false');
      expect(onClose).not.toHaveBeenCalled();
      await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
    }
    await userEvent.keyboard('{Escape}');
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('a dialog opened from a menu item returns focus to the menu button', async () => {
    document.body.innerHTML = `<sb-menu><button type="button" data-menu-trigger>Document</button>
      <div data-menu-content><button type="button" data-menu-item>Rename</button></div></sb-menu>`;
    const trigger = document.querySelector<HTMLButtonElement>('[data-menu-trigger]')!;
    const item = document.querySelector<HTMLButtonElement>('[data-menu-item]')!;
    item.addEventListener('click', () => {
      const handle = dialog({
        title: 'Rename',
        message: 'New name',
        onClose: () => handle.destroy(),
      });
    });
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    await vi.waitFor(() => expect(document.activeElement).toBe(item));
    await userEvent.keyboard('{Enter}');
    await vi.waitFor(() => expect(document.querySelector('dialog[open]')).not.toBeNull());
    await userEvent.keyboard('{Escape}');
    await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
    expect(document.querySelector('dialog[open]')).toBeNull();
  });
});
