// Documented interactions of the tooltip, driven with real input in each engine.
import './test-setup.js';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { defineTooltip } from '@statebloom/view/overlays';

beforeAll(() => defineTooltip());
afterEach(() => document.body.replaceChildren());

function mount() {
  document.body.innerHTML = `<sb-tooltip><button type="button" data-tooltip-trigger>Save</button><div data-tooltip-content>Ctrl+S</div></sb-tooltip><p style="margin-top:200px">elsewhere</p>`;
  const trigger = document.querySelector('button')!;
  const content = document.querySelector<HTMLElement>('[data-tooltip-content]')!;
  const shown = (visible: boolean): Promise<void> =>
    vi.waitFor(() => expect(content.checkVisibility({ visibilityProperty: true })).toBe(visible));
  return { trigger, shown };
}

describe('tooltip with real input', () => {
  it('shows on hover and hides when the pointer leaves', async () => {
    const { trigger, shown } = mount();
    await shown(false);
    await userEvent.hover(trigger);
    await shown(true);
    await userEvent.hover(document.querySelector('p')!);
    await shown(false);
  });

  it('shows on focus, hides on Escape and keeps focus', async () => {
    const { trigger, shown } = mount();
    trigger.focus();
    await shown(true);
    await userEvent.keyboard('{Escape}');
    await shown(false);
    expect(document.activeElement).toBe(trigger);
  });
});
