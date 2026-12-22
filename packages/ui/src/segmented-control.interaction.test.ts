// Documented interactions of the segmented control, driven with real input in each engine.
import './test-setup.js';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { defineToggleGroup } from '@statebloom/view';

beforeAll(() => defineToggleGroup());
afterEach(() => document.body.replaceChildren());

function mount() {
  document.body.innerHTML = `<sb-toggle-group aria-label="Range" type="single">
    <sb-toggle value="day">Day</sb-toggle><sb-toggle value="week">Week</sb-toggle><sb-toggle value="month">Month</sb-toggle>
  </sb-toggle-group>`;
  return [...document.querySelectorAll<HTMLElement>('sb-toggle')];
}

const pressed = (element: HTMLElement): string | null => element.getAttribute('aria-pressed');

describe('segmented control with real input', () => {
  it('a click presses a segment and a second click clears it', async () => {
    const [, week] = mount();
    await userEvent.click(week!);
    expect(pressed(week!)).toBe('true');
    await userEvent.click(week!);
    expect(pressed(week!)).toBe('false');
  });

  it('arrows wrap and Home and End move focus; Enter and Space press', async () => {
    const [day, week, month] = mount();
    day!.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(week);
    expect(pressed(week!)).toBe('false');
    await userEvent.keyboard('{Enter}');
    expect(pressed(week!)).toBe('true');
    await userEvent.keyboard('{End}');
    expect(document.activeElement).toBe(month);
    await userEvent.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(day);
    await userEvent.keyboard(' ');
    expect(pressed(day!)).toBe('true');
    expect(pressed(week!)).toBe('false');
    await userEvent.keyboard('{ArrowLeft}{Home}');
    expect(document.activeElement).toBe(day);
  });

  it('Arrow Down and Arrow Up are left to the page', async () => {
    const [, week] = mount();
    week!.focus();
    const left: string[] = [];
    const record = (event: KeyboardEvent): void => {
      if (!event.defaultPrevented) left.push(event.key);
    };
    document.addEventListener('keydown', record);
    await userEvent.keyboard('{ArrowDown}{ArrowUp}');
    document.removeEventListener('keydown', record);
    expect(left).toEqual(['ArrowDown', 'ArrowUp']);
    expect(document.activeElement).toBe(week);
  });
});
