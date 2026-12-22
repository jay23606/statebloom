// Documented interactions of the input OTP, driven with real input in each engine.
import './test-setup.js';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cdp, server, userEvent } from 'vitest/browser';
import type {} from '@vitest/browser-playwright';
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

/** An `input` event as an IME fires it while the text is still being composed. */
function compose(input: HTMLInputElement, text: string): void {
  input.value = text;
  input.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, isComposing: true }));
}

const boxText = (input: HTMLInputElement): string =>
  [...input.parentElement!.querySelectorAll('[data-otp-index]')]
    .map((box) => box.textContent)
    .join('');

describe('input OTP with Unicode digits and an IME', () => {
  it.each([
    ['full-width', '１２３'],
    ['Arabic-Indic', '١٢٣'],
    ['Devanagari', '१२३'],
    ['mathematical bold (outside the BMP)', '𝟏𝟐𝟑'],
  ])('turns %s digits into ASCII digits', async (_name, text) => {
    const { input, onInput } = mount();
    await userEvent.click(input);
    await userEvent.fill(input, text);
    expect(input.value).toBe('123');
    expect(onInput).toHaveBeenLastCalledWith('123');
  });

  it('turns pasted full-width digits into ASCII digits', async () => {
    const { input, onInput } = mount();
    const source = document.createElement('input');
    source.value = '１２３ ４';
    document.body.append(source);
    await userEvent.click(source);
    await userEvent.keyboard('{ControlOrMeta>}a{/ControlOrMeta}');
    await userEvent.copy();
    await userEvent.click(input);
    await userEvent.paste();
    expect(input.value).toBe('1234');
    expect(onInput).toHaveBeenLastCalledWith('1234');
  });

  it('shows the digits being composed but publishes only the finished ones, once', () => {
    const { input, onInput } = mount();
    compose(input, '１');
    compose(input, '１２');
    expect(input.value).toBe('１２');
    expect(boxText(input)).toBe('12');
    expect(onInput).not.toHaveBeenCalled();

    input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '１２' }));
    // Firefox fires the final `input` after `compositionend`; the others fire it before.
    input.dispatchEvent(new InputEvent('input', { bubbles: true, data: '１２' }));
    expect(input.value).toBe('12');
    expect(boxText(input)).toBe('12');
    expect(onInput).toHaveBeenCalledTimes(1);
    expect(onInput).toHaveBeenCalledWith('12');
  });

  it.skipIf(server.browser !== 'chromium')(
    'keeps a real composition alive until it is committed',
    async () => {
      const { input, onInput } = mount();
      const starts = vi.fn();
      input.addEventListener('compositionstart', starts);
      await userEvent.click(input);
      const session = cdp();
      for (const text of ['１', '１２', '１２３']) {
        await session.send('Input.imeSetComposition', {
          selectionEnd: text.length,
          selectionStart: text.length,
          text,
        });
        expect(input.value).toBe(text);
      }
      expect(starts).toHaveBeenCalledTimes(1);
      expect(onInput).not.toHaveBeenCalled();
      await session.send('Input.insertText', { text: '１２３' });
      expect(input.value).toBe('123');
      expect(onInput).toHaveBeenCalledTimes(1);
      expect(onInput).toHaveBeenCalledWith('123');
    }
  );
});
