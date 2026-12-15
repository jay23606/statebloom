/** @vitest-environment jsdom */
// Range presets honour `min`/`max` like the calendar and typed routes do: an out-of-bounds preset is
// ARIA-disabled and commits nothing, and an in-bounds preset commits and closes the dialog.
import './test-setup.js';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { DatePickerElement, type RangeDatePickerConfiguration } from './date-picker.js';

beforeAll(() => {
  if (!customElements.get('sb-date-picker-presets')) {
    customElements.define('sb-date-picker-presets', DatePickerElement);
  }
});

afterEach(() => {
  document.body.replaceChildren();
});

function mountRange(overrides: Partial<RangeDatePickerConfiguration>): DatePickerElement {
  const el = document.createElement('sb-date-picker-presets') as DatePickerElement;
  document.body.append(el);
  el.configuration = { label: 'Window', locale: 'en-US', mode: 'range', ...overrides };
  el.querySelector<HTMLButtonElement>('[data-dp-trigger]')?.click();
  return el;
}

function preset(el: DatePickerElement, label: string): HTMLButtonElement {
  const button = [...el.querySelectorAll<HTMLButtonElement>('[data-dp-preset]')].find(
    (candidate) => candidate.textContent?.trim() === label
  );
  if (!button) throw new Error(`preset ${label} not rendered`);
  return button;
}

describe('range presets respect min/max', () => {
  const presets = [
    { label: 'June', range: { end: '2026-06-30', start: '2026-06-01' } },
    { label: 'Mid June', range: { end: '2026-06-18', start: '2026-06-12' } },
  ];

  it('an out-of-bounds preset is ARIA-disabled and does not commit', () => {
    const onChange = vi.fn();
    const el = mountRange({ max: '2026-06-20', min: '2026-06-10', onChange, presets });
    const june = preset(el, 'June');
    expect(june.getAttribute('aria-disabled')).toBe('true');
    june.click();
    expect(onChange).not.toHaveBeenCalled();
    expect(el.querySelector('[data-dp-dialog]')).not.toBeNull();
  });

  it('an in-bounds preset still commits and closes the dialog', () => {
    const onChange = vi.fn();
    const el = mountRange({ max: '2026-06-20', min: '2026-06-10', onChange, presets });
    const mid = preset(el, 'Mid June');
    expect(mid.hasAttribute('aria-disabled')).toBe(false);
    mid.click();
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ end: '2026-06-18', start: '2026-06-12' });
    expect(el.querySelector('[data-dp-dialog]')).toBeNull();
  });

  it('without min/max every preset commits', () => {
    const onChange = vi.fn();
    const el = mountRange({ onChange, presets });
    expect(preset(el, 'June').hasAttribute('aria-disabled')).toBe(false);
    preset(el, 'June').click();
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ end: '2026-06-30', start: '2026-06-01' });
  });
});
