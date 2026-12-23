// `sb-date-picker` is form-associated. A named picker contributes its committed value to the form
// (a single date as `name`, a range as `name-start` / `name-end`), never the text it rejected; it
// restores its initial value on form reset and honours form-level disabling.
//
// jsdom implements `attachInternals()` but not `setFormValue`/`setValidity`, so `new FormData(form)`
// cannot see a form-associated element here (same limitation noted in switch.a11y.test.ts). The
// internals are replaced with a recorder, and assertions are made on what the picker hands them:
// exactly the values a real browser folds into `FormData` and constraint validation.
import './test-setup.js';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DatePickerElement,
  type RangeDatePickerConfiguration,
  type SingleDatePickerConfiguration,
} from './date-picker.js';

interface RecordedInternals {
  message: string;
  state?: File | FormData | string | null | undefined;
  valid: boolean;
  value: File | FormData | string | null;
}

const recorded = new WeakMap<HTMLElement, RecordedInternals>();

beforeAll(() => {
  if (!customElements.get('sb-date-picker-form')) {
    customElements.define('sb-date-picker-form', DatePickerElement);
  }
});

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'attachInternals').mockImplementation(function (
    this: HTMLElement
  ) {
    const state: RecordedInternals = { message: '', valid: true, value: null };
    recorded.set(this, state);
    return {
      form: this.closest('form'),
      setFormValue: (
        value: File | FormData | string | null,
        restorable?: File | FormData | string | null
      ): void => {
        state.value = value;
        state.state = restorable;
      },
      setValidity: (flags?: ValidityStateFlags, message?: string): void => {
        state.valid = !Object.values(flags ?? {}).some(Boolean);
        state.message = message ?? '';
      },
    } as unknown as ElementInternals;
  });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function mountDate(
  config: SingleDatePickerConfiguration | RangeDatePickerConfiguration
): DatePickerElement {
  const form = document.createElement('form');
  // Enter commits call `requestSubmit()`, which a real engine answers by navigating the test frame.
  form.addEventListener('submit', (event) => event.preventDefault());
  document.body.append(form);
  const el = document.createElement('sb-date-picker-form') as DatePickerElement;
  form.append(el);
  el.configuration = config;
  return el;
}

function state(el: DatePickerElement): RecordedInternals {
  const internals = recorded.get(el);
  if (!internals) throw new Error('attachInternals was never called');
  return internals;
}

function entries(el: DatePickerElement): Array<[string, string]> {
  const value = state(el).value;
  if (Object.prototype.toString.call(value) !== '[object FormData]') {
    throw new Error('expected a FormData form value');
  }
  const form = value as FormData;
  return [...form.entries()].map(([name, entry]) => [name, String(entry)]);
}

function typeInto(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function keydown(target: Element, key: string): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key }));
}

describe('DatePicker form association', () => {
  it('a named picker-only date picker submits its committed value under `name`', () => {
    const el = mountDate({ label: 'Due', locale: 'en-US', name: 'due', value: '2026-06-10' });
    expect(DatePickerElement.formAssociated).toBe(true);
    expect(el.getAttribute('name')).toBe('due');
    expect(state(el).value).toBe('2026-06-10');
  });

  it('picking a day updates the submitted value; clearing submits the empty string', () => {
    const el = mountDate({ label: 'Due', locale: 'en-US', name: 'due', value: '2026-06-10' });
    el.querySelector<HTMLButtonElement>('[data-dp-trigger]')?.click();
    el.querySelector<HTMLElement>('[data-date="2026-06-15"]')?.click();
    expect(state(el).value).toBe('2026-06-15');
    el.querySelector<HTMLButtonElement>('[data-dp-trigger]')?.click();
    el.querySelector<HTMLButtonElement>('[data-dp-clear]')?.click();
    expect(state(el).value).toBe('');
  });

  it('an unnamed picker contributes nothing', () => {
    const el = mountDate({ label: 'Due', locale: 'en-US', value: '2026-06-10' });
    expect(el.hasAttribute('name')).toBe(false);
    expect(state(el).value).toBeNull();
  });

  it('a range picker submits `name-start` / `name-end` (empty strings while unset)', () => {
    const el = mountDate({
      label: 'Window',
      locale: 'en-US',
      mode: 'range',
      name: 'window',
      value: { end: '2026-06-20', start: '2026-06-10' },
    });
    expect(entries(el)).toEqual([
      ['window-start', '2026-06-10'],
      ['window-end', '2026-06-20'],
    ]);
    el.configuration = {
      label: 'Window',
      locale: 'en-US',
      mode: 'range',
      name: 'window',
      value: null,
    };
    expect(entries(el)).toEqual([
      ['window-start', ''],
      ['window-end', ''],
    ]);
  });

  it.each(['2026-02-31', '2026-04-31', '2025-02-29'])(
    'reads the impossible configured date %s as empty',
    (impossible) => {
      const shared = { label: 'Due', locale: 'en-US', name: 'due', textEntry: true } as const;
      const single = mountDate({ ...shared, value: impossible });
      expect(state(single).value).toBe('');
      expect(single.querySelector<HTMLInputElement>('[data-dp-input]')?.value).toBe('');

      for (const value of [
        { end: impossible, start: '2024-01-10' },
        { end: '2026-12-10', start: impossible },
      ]) {
        const range = mountDate({ ...shared, mode: 'range', value });
        expect(entries(range)).toEqual([
          ['due-start', ''],
          ['due-end', ''],
        ]);
      }
    }
  );

  it('keeps a configured leap day', () => {
    const el = mountDate({ label: 'Due', locale: 'en-US', name: 'due', value: '2024-02-29' });
    expect(state(el).value).toBe('2024-02-29');
  });

  it('the typed text fields of a named picker carry no `name`', () => {
    const single = mountDate({
      label: 'Due',
      locale: 'en-US',
      name: 'due',
      textEntry: true,
      value: '2026-06-10',
    });
    expect(single.querySelector('[data-dp-input]')?.hasAttribute('name')).toBe(false);
    const range = mountDate({
      label: 'Window',
      locale: 'en-US',
      mode: 'range',
      name: 'window',
      textEntry: true,
    });
    for (const input of range.querySelectorAll('[data-dp-input]')) {
      expect(input.hasAttribute('name')).toBe(false);
    }
  });

  it('a rejected typed date is never the submitted value and marks the field invalid', () => {
    const el = mountDate({
      label: 'Due',
      locale: 'en-US',
      name: 'due',
      textEntry: true,
      value: '2026-06-10',
    });
    const input = el.querySelector<HTMLInputElement>('[data-dp-input]');
    if (!input) throw new Error('input not rendered');
    typeInto(input, '2026-02-30');
    keydown(input, 'Enter');
    expect(state(el).value).toBe('2026-06-10');
    expect(state(el).valid).toBe(false);
    expect(state(el).message).not.toBe('');
    typeInto(input, '2026-07-01');
    keydown(input, 'Enter');
    expect(state(el).value).toBe('2026-07-01');
    expect(state(el).valid).toBe(true);
  });

  it('a rejected typed range is not submitted and marks the field invalid', () => {
    const el = mountDate({
      label: 'Window',
      locale: 'en-US',
      mode: 'range',
      name: 'window',
      textEntry: true,
      value: { end: '2026-06-20', start: '2026-06-10' },
    });
    const start = el.querySelector<HTMLInputElement>('[data-dp-input-start]');
    if (!start) throw new Error('input not rendered');
    typeInto(start, '2026-07-30'); // after the committed end → reversed pair
    keydown(start, 'Enter');
    expect(entries(el)).toEqual([
      ['window-start', '2026-06-10'],
      ['window-end', '2026-06-20'],
    ]);
    expect(state(el).valid).toBe(false);
  });

  it('form reset restores the initial value, the field text, and tells onChange', () => {
    const onChange = vi.fn();
    const el = mountDate({
      label: 'Due',
      locale: 'en-US',
      name: 'due',
      onChange,
      textEntry: true,
      value: '2026-06-10',
    });
    const input = el.querySelector<HTMLInputElement>('[data-dp-input]');
    if (!input) throw new Error('input not rendered');
    typeInto(input, '2026-07-01');
    keydown(input, 'Enter');
    typeInto(input, '2026-13-45');
    keydown(input, 'Enter');
    onChange.mockClear();
    el.closest('form')?.reset(); // jsdom resets the light-DOM text control natively…
    el.formResetCallback(); // …and a real browser then runs the callback
    expect(input.value).toBe('2026-06-10');
    expect(state(el).value).toBe('2026-06-10');
    expect(state(el).valid).toBe(true);
    expect(onChange).toHaveBeenCalledExactlyOnceWith('2026-06-10');
  });

  it('form reset restores an initial range', () => {
    const onChange = vi.fn();
    const el = mountDate({
      label: 'Window',
      locale: 'en-US',
      mode: 'range',
      name: 'window',
      onChange,
      value: { end: '2026-06-20', start: '2026-06-10' },
    });
    el.querySelector<HTMLButtonElement>('[data-dp-trigger]')?.click();
    el.querySelector<HTMLElement>('[data-date="2026-06-15"]')?.click();
    el.querySelector<HTMLElement>('[data-date="2026-06-18"]')?.click();
    onChange.mockClear();
    el.formResetCallback();
    expect(entries(el)).toEqual([
      ['window-start', '2026-06-10'],
      ['window-end', '2026-06-20'],
    ]);
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ end: '2026-06-20', start: '2026-06-10' });
  });

  it('formDisabledCallback disables the controls and closes an open calendar', () => {
    const el = mountDate({ label: 'Due', locale: 'en-US', name: 'due', value: '2026-06-10' });
    el.querySelector<HTMLButtonElement>('[data-dp-trigger]')?.click();
    expect(el.querySelector('[data-dp-dialog]')).not.toBeNull();
    el.formDisabledCallback(true);
    expect(el.querySelector('[data-dp-dialog]')).toBeNull();
    expect(el.querySelector<HTMLButtonElement>('[data-dp-trigger]')?.disabled).toBe(true);
    el.formDisabledCallback(false);
    expect(el.querySelector<HTMLButtonElement>('[data-dp-trigger]')?.disabled).toBe(false);
  });
});

describe('DatePicker form state restore', () => {
  const single = { label: 'Due', locale: 'en-US', name: 'due', value: '2026-06-10' } as const;
  const range = {
    label: 'Window',
    locale: 'en-US',
    mode: 'range',
    name: 'window',
    value: { end: '2026-06-20', start: '2026-06-10' },
  } as const;

  it('stores the value as state, also while disabled or unnamed', () => {
    expect(state(mountDate({ ...single, disabled: true })).state).toBe('2026-06-10');
    const unnamed = mountDate({ label: 'W', locale: 'en-US', mode: 'range', value: range.value });
    expect(state(unnamed).state).toBe('["2026-06-10","2026-06-20"]');
  });

  it('restores a single date, rewrites the typed text, tells onChange, and keeps reset', () => {
    const onChange = vi.fn();
    const el = mountDate({ ...single, onChange, textEntry: true });
    const input = el.querySelector<HTMLInputElement>('[data-dp-input]');
    if (!input) throw new Error('input not rendered');
    typeInto(input, 'junk');
    el.formStateRestoreCallback('2026-07-01', 'restore');
    expect(input.value).toBe('2026-07-01');
    expect(state(el).value).toBe('2026-07-01');
    expect(onChange).toHaveBeenCalledExactlyOnceWith('2026-07-01');
    el.formStateRestoreCallback('', 'restore');
    expect(state(el).value).toBe('');
    el.formResetCallback();
    expect(state(el).value).toBe('2026-06-10');
  });

  it('typed fields take the configured autocomplete, and `off` without one', () => {
    const tokens = (el: DatePickerElement): (string | null)[] =>
      [...el.querySelectorAll('[data-dp-input]')].map((input) =>
        input.getAttribute('autocomplete')
      );
    expect(tokens(mountDate({ ...single, textEntry: true }))).toEqual(['off']);
    expect(tokens(mountDate({ ...single, autocomplete: 'bday', textEntry: true }))).toEqual([
      'bday',
    ]);
    expect(tokens(mountDate({ ...range, textEntry: true }))).toEqual(['off', 'off']);
    expect(tokens(mountDate({ ...range, autocomplete: 'on', textEntry: true }))).toEqual([
      'on',
      'on',
    ]);
  });

  it('a secret autocomplete token stores no restorable state and ignores a restored one', () => {
    const el = mountDate({ ...single, autocomplete: 'one-time-code', textEntry: true });
    expect(state(el).state).toBeNull();
    expect(state(el).value).toBe('2026-06-10');
    el.formStateRestoreCallback('2026-07-01', 'restore');
    expect(state(el).value).toBe('2026-06-10');
  });

  it('restores a range into a disabled picker, and a cleared one', () => {
    const el = mountDate({ ...range, disabled: true });
    el.formStateRestoreCallback('["2026-07-01","2026-07-05"]', 'restore');
    expect(state(el).state).toBe('["2026-07-01","2026-07-05"]');
    el.formStateRestoreCallback('[]', 'restore');
    expect(state(el).state).toBe('[]');
  });

  it.each([null, 'nope', '2026-02-30', '2026-09-01', '["2026-06-11","2026-06-12"]'])(
    'single mode ignores %s',
    (restored) => {
      const el = mountDate({ ...single, max: '2026-08-01' });
      el.formStateRestoreCallback(restored, 'restore');
      expect(state(el).value).toBe('2026-06-10');
    }
  );

  it.each([
    '',
    '2026-07-01',
    '["2026-07-01"]',
    '[1,2]',
    '["2026-07-01","2026-09-01"]',
    '{"start":"2026-07-01"}',
  ])('range mode ignores %s', (restored) => {
    const el = mountDate({ ...range, max: '2026-08-01' });
    el.formStateRestoreCallback(restored, 'restore');
    expect(entries(el)).toEqual([
      ['window-start', '2026-06-10'],
      ['window-end', '2026-06-20'],
    ]);
  });

  it('applies a state restored before the configuration once it is set', () => {
    const el = document.createElement('sb-date-picker-form') as DatePickerElement;
    document.body.append(el);
    el.formStateRestoreCallback('2026-07-01', 'restore');
    const onChange = vi.fn();
    el.configuration = { ...single, onChange };
    expect(state(el).value).toBe('2026-07-01');
    expect(onChange).toHaveBeenCalledExactlyOnceWith('2026-07-01');
    el.formResetCallback();
    expect(state(el).value).toBe('2026-06-10');
  });
});

describe('sb-date-picker disabled configuration', () => {
  it('a disabled named single picker passes null to setFormValue, then the value again', () => {
    const config = { label: 'Due', locale: 'en-US', name: 'due', value: '2026-06-10' };
    const el = mountDate({ ...config, disabled: true });
    expect(state(el).value).toBeNull();
    el.configuration = { ...config, disabled: false };
    expect(state(el).value).toBe('2026-06-10');
  });

  it('a disabled named range picker passes null to setFormValue', () => {
    const config = {
      label: 'Window',
      locale: 'en-US',
      mode: 'range' as const,
      name: 'window',
      value: { end: '2026-06-20', start: '2026-06-10' },
    };
    const el = mountDate({ ...config, disabled: true });
    expect(state(el).value).toBeNull();
    el.configuration = { ...config, disabled: false };
    expect(entries(el)).toEqual([
      ['window-start', '2026-06-10'],
      ['window-end', '2026-06-20'],
    ]);
  });
});
