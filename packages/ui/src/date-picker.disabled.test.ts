/** @vitest-environment jsdom */
// DatePicker: pushing `disabled: true` while the calendar is open closes the dialog, and no day /
// preset / clear control can commit afterwards. The Slider counterpart lives in
// `slider.disabled.test.ts`.
import './test-setup.js';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  DatePickerElement,
  type RangeDatePickerConfiguration,
  type SingleDatePickerConfiguration,
} from './date-picker.js';

beforeAll(() => {
  if (!customElements.get('sb-date-picker-disabled')) {
    customElements.define('sb-date-picker-disabled', DatePickerElement);
  }
});

afterEach(() => {
  document.body.replaceChildren();
});

function mountDate(
  config: SingleDatePickerConfiguration | RangeDatePickerConfiguration
): DatePickerElement {
  const el = document.createElement('sb-date-picker-disabled') as DatePickerElement;
  document.body.append(el);
  el.configuration = config;
  el.querySelector<HTMLButtonElement>('[data-dp-trigger]')?.click();
  return el;
}

describe('disabling an open DatePicker stops commits', () => {
  it('a disabled config pushed while open closes the dialog and a day click cannot commit', () => {
    const onChange = vi.fn();
    const config: SingleDatePickerConfiguration = {
      label: 'Date',
      locale: 'en-US',
      onChange,
      value: '2026-06-10',
    };
    const el = mountDate(config);
    const stale = el.querySelector<HTMLElement>('[data-date="2026-06-15"]');
    expect(stale).not.toBeNull();
    el.configuration = { ...config, disabled: true };
    expect(el.querySelector('[data-dp-dialog]')).toBeNull();
    stale?.click(); // a click that was already queued against the old dialog
    expect(onChange).not.toHaveBeenCalled();
  });

  it('a range preset and Clear from a stale dialog cannot commit once disabled', () => {
    const onChange = vi.fn();
    const config: RangeDatePickerConfiguration = {
      label: 'Window',
      locale: 'en-US',
      mode: 'range',
      onChange,
      presets: [{ label: 'June', range: { end: '2026-06-30', start: '2026-06-01' } }],
      value: { end: '2026-06-20', start: '2026-06-10' },
    };
    const el = mountDate(config);
    const preset = el.querySelector<HTMLButtonElement>('[data-dp-preset]');
    const clear = el.querySelector<HTMLButtonElement>('[data-dp-clear]');
    el.configuration = { ...config, disabled: true };
    preset?.click();
    clear?.click();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('keyboard selection in an already-disabled grid commits nothing', () => {
    const onChange = vi.fn();
    const config: SingleDatePickerConfiguration = {
      label: 'Date',
      locale: 'en-US',
      onChange,
      value: '2026-06-10',
    };
    const el = mountDate(config);
    const grid = el.querySelector('tbody');
    el.configuration = { ...config, disabled: true };
    grid?.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }));
    expect(onChange).not.toHaveBeenCalled();
  });
});
