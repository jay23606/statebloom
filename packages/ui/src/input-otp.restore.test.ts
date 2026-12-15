/** @vitest-environment jsdom */
// A one-time code must never become restorable form state (see `input.restore.test.ts`). jsdom's
// `attachInternals()` has no `setFormValue`, so the internals are recorded.
import './test-setup.js';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { InputOtpElement, type InputOtpConfiguration } from './input-otp.js';

type FormValue = File | FormData | string | null;

const recorded = new WeakMap<HTMLElement, (readonly [FormValue, FormValue | undefined])[]>();

beforeAll(() => {
  if (!customElements.get('sb-input-otp')) customElements.define('sb-input-otp', InputOtpElement);
});

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'attachInternals').mockImplementation(function (
    this: HTMLElement
  ) {
    const calls: (readonly [FormValue, FormValue | undefined])[] = [];
    recorded.set(this, calls);
    return {
      ariaInvalid: null,
      form: this.closest('form'),
      reportValidity: (): boolean => true,
      setFormValue: (value: FormValue, state?: FormValue): void => {
        calls.push([value, state]);
      },
      setValidity: (): void => {},
    } as unknown as ElementInternals;
  });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function mount(config: Partial<InputOtpConfiguration> = {}): InputOtpElement {
  const el = document.createElement('sb-input-otp') as InputOtpElement;
  document.body.append(el);
  el.configuration = { label: 'Verification code', ...config };
  return el;
}

describe('InputOtpElement restorable state', () => {
  it('the code is never offered as restorable state', () => {
    const el = mount();
    const input = el.querySelector('input')!;
    input.value = '123456';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const calls = recorded.get(el)!;
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every(([, state]) => state === null)).toBe(true);
    // The submission value is untouched: the code still reaches the form, as the raw string.
    expect(calls.at(-1)![0]).toBe('123456');
  });

  it('an empty code submits an empty string, like a native text control', () => {
    const el = mount();
    expect(recorded.get(el)!.at(-1)).toEqual(['', null]);
  });

  it('a configuration-disabled code submits nothing', () => {
    const el = mount({ disabled: true, value: '123456' });
    expect(recorded.get(el)!.at(-1)).toEqual([null, null]);
    el.configuration = { disabled: false, label: 'Verification code', value: '123456' };
    expect(recorded.get(el)!.at(-1)).toEqual(['123456', null]);
  });

  it('a restored state is ignored', () => {
    const el = mount();
    el.formStateRestoreCallback(JSON.stringify({ value: '123456' }), 'restore');
    expect(el.querySelector('input')!.value).toBe('');
    expect(el.isDirty).toBe(false);

    const early = document.createElement('sb-input-otp') as InputOtpElement;
    document.body.append(early);
    early.formStateRestoreCallback(JSON.stringify({ value: '654321' }), 'restore');
    early.configuration = { label: 'Verification code' };
    expect(early.querySelector('input')!.value).toBe('');
    expect(early.isDirty).toBe(false);
  });
});
