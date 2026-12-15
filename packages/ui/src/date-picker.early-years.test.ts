/** @vitest-environment jsdom */
// Civil-date arithmetic is correct for years 0000-0099 (`Date.UTC` would map them to 1900-1999) as
// well as for years 2000+.
import './test-setup.js';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { DatePickerElement, type SingleDatePickerConfiguration } from './date-picker.js';

beforeAll(() => {
  if (!customElements.get('sb-date-picker-early-years')) {
    customElements.define('sb-date-picker-early-years', DatePickerElement);
  }
});

afterEach(() => {
  document.body.replaceChildren();
});

function mountSingle(overrides: Partial<SingleDatePickerConfiguration>): DatePickerElement {
  const el = document.createElement('sb-date-picker-early-years') as DatePickerElement;
  document.body.append(el);
  el.configuration = { label: 'Date', locale: 'en-US', ...overrides };
  el.querySelector<HTMLButtonElement>('[data-dp-trigger]')?.click();
  return el;
}

function keydown(target: Element, key: string): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key }));
}

function pressKeys(el: DatePickerElement, ...keys: string[]): void {
  const grid = el.querySelector('tbody');
  if (!grid) throw new Error('grid not rendered');
  for (const key of keys) keydown(grid, key);
}

describe('years 0000-0099', () => {
  it('ArrowRight then Enter from 0099-06-10 commits 0099-06-11', () => {
    const onChange = vi.fn();
    const el = mountSingle({ onChange, value: '0099-06-10' });
    pressKeys(el, 'ArrowRight', 'Enter');
    expect(onChange).toHaveBeenCalledExactlyOnceWith('0099-06-11');
  });

  it("the grid uses the real year's leap rule (year 0000 is a leap year, 1900 is not)", () => {
    const el = mountSingle({ value: '0000-02-10' });
    const feb = [...el.querySelectorAll<HTMLElement>('[data-dp-day]')].filter(
      (cell) => !cell.hasAttribute('data-outside')
    );
    expect(feb).toHaveLength(29);
    expect(feb[0]?.dataset['date']).toBe('0000-02-01');
  });

  it('typed entry validates the day against the real year (0000 is a leap year)', () => {
    const onChange = vi.fn();
    const el = document.createElement('sb-date-picker-early-years') as DatePickerElement;
    document.body.append(el);
    el.configuration = { label: 'Date', locale: 'en-US', onChange, textEntry: true };
    const input = el.querySelector<HTMLInputElement>('[data-dp-input]');
    if (!input) throw new Error('input not rendered');
    input.value = '0100-02-29'; // 0100 is not a leap year (divisible by 100, not 400)
    input.dispatchEvent(new Event('input', { bubbles: true }));
    keydown(input, 'Enter');
    expect(onChange).not.toHaveBeenCalled();
    input.value = '0000-02-29';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    keydown(input, 'Enter');
    expect(onChange).toHaveBeenCalledExactlyOnceWith('0000-02-29');
  });

  it('ArrowRight then Enter from 2026-12-31 commits 2027-01-01', () => {
    const onChange = vi.fn();
    const el = mountSingle({ onChange, value: '2026-12-31' });
    pressKeys(el, 'ArrowRight', 'Enter');
    expect(onChange).toHaveBeenCalledExactlyOnceWith('2027-01-01');
  });
});
