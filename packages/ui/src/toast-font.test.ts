// The toast's action and dismiss buttons take the toast's font, not the browser's button face, with
// the checked-in stylesheet, and stay at least 24 CSS px high (SC 2.5.8).
import './test-setup.js';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { defineToaster, toast } from '@statebloom/view/overlays';

beforeAll(async () => {
  const sheet = document.createElement('link');
  sheet.rel = 'stylesheet';
  sheet.href = new URL('../styles.css', import.meta.url).href;
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  sheet.addEventListener('load', () => resolve());
  sheet.addEventListener('error', reject);
  document.head.append(sheet);
  await promise;
  defineToaster();
});
afterEach(() => document.body.replaceChildren());

describe('toast buttons', () => {
  it('inherit the toast font and keep 24px targets', () => {
    const el = document.createElement('sb-toaster');
    document.body.append(el);
    toast.error('Failed', { action: { label: 'Undo', onClick: () => {} } });

    const toastEl = el.querySelector<HTMLElement>('[data-testid="toast"]')!;
    const buttons = [...toastEl.querySelectorAll<HTMLButtonElement>('button')];
    expect(buttons).toHaveLength(2);

    const font = getComputedStyle(toastEl);
    for (const button of buttons) {
      const style = getComputedStyle(button);
      expect(style.fontFamily).toBe(font.fontFamily);
      expect(style.fontSize).toBe(font.fontSize);
      expect(button.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
      expect(button.getBoundingClientRect().width).toBeGreaterThanOrEqual(24);
    }
  });
});
