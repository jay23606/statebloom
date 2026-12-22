// Documented interactions of the input OTP, driven with real input in each engine.
import './test-setup.js';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { defineInputOtp, type InputOtpElement } from './input-otp.js';

beforeAll(() => defineInputOtp());
afterEach(() => document.body.replaceChildren());

function mount() {
  const onInput = vi.fn();
  const element = document.createElement('sb-input-otp') as InputOtpElement;
  element.configuration = { label: 'Code', length: 4, onInput };
  document.body.append(element);
  return { input: element.querySelector('input')!, onInput };
}

describe('input OTP with real input', () => {
  it('a click focuses the one field, typed digits fill it and Backspace deletes', async () => {
    const { input, onInput } = mount();
    await userEvent.click(input);
    expect(document.activeElement).toBe(input);
    await userEvent.keyboard('12');
    expect(input.value).toBe('12');
    await userEvent.keyboard('{Backspace}');
    expect(input.value).toBe('1');
    expect(onInput).toHaveBeenLastCalledWith('1');
  });

  it('drops letters and cuts digits past the length', async () => {
    const { input } = mount();
    await userEvent.click(input);
    await userEvent.keyboard('1a2-34567');
    expect(input.value).toBe('1234');
  });
});
