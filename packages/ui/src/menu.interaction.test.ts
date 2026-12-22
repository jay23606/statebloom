// Documented interactions of a menu, driven with real input in each engine.
import './test-setup.js';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { defineMenu } from '@statebloom/view/overlays';

beforeAll(() => defineMenu());
afterEach(async () => {
  document.body.replaceChildren();
  // Park the pointer: an item opening under a resting pointer takes the highlight.
  const corner = document.createElement('div');
  document.body.append(corner);
  corner.style.cssText = 'position:fixed;right:0;bottom:0;width:4px;height:4px';
  await userEvent.hover(corner);
  corner.remove();
});

function mount() {
  const chosen = vi.fn();
  document.body.innerHTML = `<sb-menu><button type="button" data-menu-trigger>Actions</button><div data-menu-content>
    <button type="button" data-menu-item>Rename</button>
    <button type="button" data-menu-item>Duplicate</button>
    <button type="button" data-menu-item aria-disabled="true">Archive</button>
  </div></sb-menu>`;
  const trigger = document.querySelector<HTMLButtonElement>('[data-menu-trigger]')!;
  const [rename, duplicate, archive] = [
    ...document.querySelectorAll<HTMLButtonElement>('[data-menu-item]'),
  ];
  for (const item of [rename!, duplicate!, archive!]) {
    item.addEventListener('click', () => chosen(item.textContent));
  }
  const open = (value: boolean): Promise<void> =>
    vi.waitFor(() => expect(trigger.getAttribute('aria-expanded')).toBe(String(value)));
  const focused = (element: Element): Promise<void> =>
    vi.waitFor(() => expect(document.activeElement).toBe(element));
  return {
    trigger,
    rename: rename!,
    duplicate: duplicate!,
    archive: archive!,
    chosen,
    open,
    focused,
  };
}

describe('menu with real input', () => {
  it('a click opens it and a click on an item runs the item and closes', async () => {
    const { trigger, duplicate, chosen, open } = mount();
    await userEvent.click(trigger);
    await open(true);
    await userEvent.click(duplicate);
    await open(false);
    expect(chosen).toHaveBeenCalledExactlyOnceWith('Duplicate');
  });

  it.each(['{Enter}', ' ', '{ArrowDown}'])('%j opens it on the first item', async (key) => {
    const { trigger, rename, open, focused } = mount();
    trigger.focus();
    await userEvent.keyboard(key);
    await open(true);
    await focused(rename);
  });

  it('Arrow Up opens on the last item; arrows, Home, End and typing move', async () => {
    const { trigger, rename, duplicate, archive, focused } = mount();
    trigger.focus();
    await userEvent.keyboard('{ArrowUp}');
    await focused(archive);
    await userEvent.keyboard('{Home}');
    await focused(rename);
    await userEvent.keyboard('{ArrowUp}');
    await focused(rename);
    await userEvent.keyboard('{ArrowDown}');
    await focused(duplicate);
    await userEvent.keyboard('{End}');
    await focused(archive);
    await userEvent.keyboard('r');
    await focused(rename);
  });

  it('Escape closes it and returns focus, and Tab closes it', async () => {
    const { trigger, open, focused } = mount();
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    await open(true);
    await userEvent.keyboard('{Escape}');
    await open(false);
    await focused(trigger);
    await userEvent.keyboard('{Enter}');
    await open(true);
    await userEvent.tab();
    await open(false);
  });
});
