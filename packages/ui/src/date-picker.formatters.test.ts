/** @vitest-environment jsdom */
// An open DatePicker reuses its Intl formatters (cached per locale) instead of constructing dozens
// of `Intl.DateTimeFormat`/`Intl.Locale` objects on every grid keystroke or month change.
import './test-setup.js';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { DatePickerElement } from './date-picker.js';

beforeAll(() => {
  if (!customElements.get('sb-date-picker-formatters')) {
    customElements.define('sb-date-picker-formatters', DatePickerElement);
  }
});

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function mountOpen(locale: string): DatePickerElement {
  const el = document.createElement('sb-date-picker-formatters') as DatePickerElement;
  document.body.append(el);
  el.configuration = { label: 'Date', locale, value: '2026-06-10' };
  el.querySelector<HTMLButtonElement>('[data-dp-trigger]')?.click();
  return el;
}

function keydown(el: DatePickerElement, key: string): void {
  el.querySelector('tbody')?.dispatchEvent(
    new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key })
  );
}

describe('DatePicker formatter reuse', () => {
  it('grid keystrokes and month changes construct no Intl formatters or locales after first open', () => {
    const el = mountOpen('en-GB');
    const formatters = vi.spyOn(Intl, 'DateTimeFormat');
    const locales = vi.spyOn(Intl, 'Locale');
    keydown(el, 'ArrowRight');
    keydown(el, 'PageDown');
    el.querySelector<HTMLButtonElement>('[data-dp-next-month]')?.click();
    expect(formatters).not.toHaveBeenCalled();
    expect(locales).not.toHaveBeenCalled();
  });

  it('changing locale re-localizes the labels', () => {
    const el = mountOpen('en-US');
    const caption = (): string => el.querySelector('h2')?.textContent?.trim() ?? '';
    expect(caption()).toBe('June 2026');
    const config = el.configuration;
    if (!config) throw new Error('configuration missing');
    el.configuration = { ...config, locale: 'de-DE' };
    expect(caption()).toBe('Juni 2026');
    const first = el.querySelector('[data-dp-day]')?.getAttribute('aria-label') ?? '';
    expect(first).toMatch(/Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag/u);
  });
});
