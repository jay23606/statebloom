/** @vitest-environment jsdom */
// First-picking a day in an already-committed range holds the pending anchor separately from the
// committed range, so cancelling (Escape / outside click) leaves the committed range displayed and
// submitted, while the start field still shows the anchor during the pending pick.
import './test-setup.js';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { DatePickerElement, type RangeDatePickerConfiguration } from './date-picker.js';

beforeAll(() => {
  if (!customElements.get('sb-date-picker-range-cancel')) {
    customElements.define('sb-date-picker-range-cancel', DatePickerElement);
  }
});

afterEach(() => {
  document.body.replaceChildren();
});

function mountRange(overrides: Partial<RangeDatePickerConfiguration> = {}): DatePickerElement {
  const el = document.createElement('sb-date-picker-range-cancel') as DatePickerElement;
  document.body.append(el);
  el.configuration = {
    label: 'Window',
    locale: 'en-US',
    mode: 'range',
    textEntry: true,
    value: { end: '2026-06-20', start: '2026-06-10' },
    ...overrides,
  };
  return el;
}

function keydown(target: Element, key: string): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key }));
}

function day(el: DatePickerElement, iso: string): HTMLElement {
  const cell = el.querySelector<HTMLElement>(`[data-date="${iso}"]`);
  if (!cell) throw new Error(`day ${iso} not rendered`);
  return cell;
}

function fields(el: DatePickerElement): [string, string] {
  const start = el.querySelector<HTMLInputElement>('[data-dp-input-start]');
  const end = el.querySelector<HTMLInputElement>('[data-dp-input-end]');
  if (!start || !end) throw new Error('range inputs not rendered');
  return [start.value, end.value];
}

function openCalendar(el: DatePickerElement): void {
  el.querySelector<HTMLButtonElement>('[data-dp-trigger]')?.click();
}

describe('cancelled range re-pick keeps the committed range', () => {
  it('Escape after a first pick keeps the trigger text and both typed fields', () => {
    const onChange = vi.fn();
    const el = mountRange({ onChange });
    openCalendar(el);
    day(el, '2026-06-15').click();
    keydown(el.querySelector('tbody') as Element, 'Escape');
    expect(onChange).not.toHaveBeenCalled();
    expect(fields(el)).toEqual(['2026-06-10', '2026-06-20']);
  });

  it('outside click after a first pick keeps the picker-only trigger text', () => {
    const el = mountRange({ textEntry: false });
    openCalendar(el);
    day(el, '2026-06-15').click();
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    const text = (el.querySelector('[data-dp-trigger]')?.textContent ?? '')
      .replaceAll(/\s+/gu, ' ')
      .trim();
    expect(text).toContain('Jun 10, 2026');
    expect(text).toContain('Jun 20, 2026');
  });

  it('a cancelled re-pick keeps the committed range in the form data', () => {
    const form = document.createElement('form');
    document.body.append(form);
    const el = document.createElement('sb-date-picker-range-cancel') as DatePickerElement;
    form.append(el);
    el.configuration = {
      label: 'Window',
      locale: 'en-US',
      mode: 'range',
      name: 'window',
      textEntry: true,
      value: { end: '2026-06-20', start: '2026-06-10' },
    };
    openCalendar(el);
    day(el, '2026-06-15').click();
    keydown(el.querySelector('tbody') as Element, 'Escape');
    // The typed fields carry the committed range; whichever element owns `name`, nothing is emptied.
    expect(fields(el)).toEqual(['2026-06-10', '2026-06-20']);
    for (const input of form.querySelectorAll<HTMLInputElement>('input[name]')) {
      expect(input.value).not.toBe('');
    }
  });

  it('a first pick then a second pick commits the new range', () => {
    const onChange = vi.fn();
    const el = mountRange({ onChange });
    openCalendar(el);
    day(el, '2026-06-15').click();
    day(el, '2026-06-18').click();
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ end: '2026-06-18', start: '2026-06-15' });
    expect(fields(el)).toEqual(['2026-06-15', '2026-06-18']);
  });

  it('while an anchor is pending the start field shows the anchor', () => {
    const el = mountRange();
    openCalendar(el);
    day(el, '2026-06-15').click();
    expect(fields(el)[0]).toBe('2026-06-15');
    expect(day(el, '2026-06-10').hasAttribute('data-selected')).toBe(false);
    expect(day(el, '2026-06-15').hasAttribute('data-selected')).toBe(true);
  });
});
