/** @vitest-environment jsdom */
// The DatePicker keeps in-flight typed text (and its error) across a parent re-render that re-pushes
// an unchanged `value`, and replaces it when the `value` really changes.
import './test-setup.js';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  DatePickerElement,
  type RangeDatePickerConfiguration,
  type SingleDatePickerConfiguration,
} from './date-picker.js';

beforeAll(() => {
  if (!customElements.get('sb-date-picker-state')) {
    customElements.define('sb-date-picker-state', DatePickerElement);
  }
});

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function mountDate(
  config: SingleDatePickerConfiguration | RangeDatePickerConfiguration,
  parent: HTMLElement = document.body
): DatePickerElement {
  const el = document.createElement('sb-date-picker-state') as DatePickerElement;
  parent.append(el);
  el.configuration = config;
  return el;
}

function typeInto(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function keydown(target: Element, key: string): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key }));
}

describe('typed draft survives an unchanged-value configuration re-push', () => {
  it('single: typing, an equal-value re-push, then blur commits the typed date', () => {
    const onChange = vi.fn();
    const config: SingleDatePickerConfiguration = {
      label: 'Due',
      locale: 'en-US',
      onChange,
      textEntry: true,
      value: '2026-06-10',
    };
    const el = mountDate(config);
    const input = el.querySelector<HTMLInputElement>('[data-dp-input]');
    if (!input) throw new Error('input not rendered');
    typeInto(input, '2026-07-01');
    el.configuration = { ...config }; // a parent re-render that did not touch the value
    expect(input.value).toBe('2026-07-01');
    input.dispatchEvent(new Event('change', { bubbles: true }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith('2026-07-01');
  });

  it('range: typing both endpoints, an equal-value re-push, then Enter commits the range', () => {
    const onChange = vi.fn();
    const config: RangeDatePickerConfiguration = {
      label: 'Window',
      locale: 'en-US',
      mode: 'range',
      onChange,
      textEntry: true,
      value: null,
    };
    const el = mountDate(config);
    const start = el.querySelector<HTMLInputElement>('[data-dp-input-start]');
    const end = el.querySelector<HTMLInputElement>('[data-dp-input-end]');
    if (!start || !end) throw new Error('range inputs not rendered');
    typeInto(start, '2026-07-01');
    typeInto(end, '2026-07-09');
    el.configuration = { ...config };
    expect([start.value, end.value]).toEqual(['2026-07-01', '2026-07-09']);
    keydown(end, 'Enter');
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ end: '2026-07-09', start: '2026-07-01' });
  });

  it('a re-push with a DIFFERENT value replaces the draft (controlled path)', () => {
    const onChange = vi.fn();
    const config: SingleDatePickerConfiguration = {
      label: 'Due',
      locale: 'en-US',
      onChange,
      textEntry: true,
      value: '2026-06-10',
    };
    const el = mountDate(config);
    const input = el.querySelector<HTMLInputElement>('[data-dp-input]');
    if (!input) throw new Error('input not rendered');
    typeInto(input, '2026-07-01');
    el.configuration = { ...config, value: '2026-08-15' };
    expect(input.value).toBe('2026-08-15');
    input.dispatchEvent(new Event('change', { bubbles: true }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('a range re-push with a DIFFERENT value replaces both drafts', () => {
    const config: RangeDatePickerConfiguration = {
      label: 'Window',
      locale: 'en-US',
      mode: 'range',
      textEntry: true,
      value: { end: '2026-06-20', start: '2026-06-10' },
    };
    const el = mountDate(config);
    const start = el.querySelector<HTMLInputElement>('[data-dp-input-start]');
    const end = el.querySelector<HTMLInputElement>('[data-dp-input-end]');
    if (!start || !end) throw new Error('range inputs not rendered');
    typeInto(start, '2026-07-01');
    el.configuration = { ...config, value: { end: '2026-09-30', start: '2026-09-01' } };
    expect([start.value, end.value]).toEqual(['2026-09-01', '2026-09-30']);
  });

  it('a rejected draft and its error message survive an equal-value re-push', () => {
    const config: SingleDatePickerConfiguration = {
      label: 'Due',
      locale: 'en-US',
      textEntry: true,
      value: '2026-06-10',
    };
    const el = mountDate(config);
    const input = el.querySelector<HTMLInputElement>('[data-dp-input]');
    if (!input) throw new Error('input not rendered');
    typeInto(input, '2026-02-30');
    keydown(input, 'Enter');
    const message = el.querySelector('[data-dp-error]')?.textContent?.trim();
    expect(message).toBeTruthy();
    el.configuration = { ...config };
    expect(input.value).toBe('2026-02-30');
    expect(el.querySelector('[data-dp-error]')?.textContent?.trim()).toBe(message);
  });

  it('a rejected range draft and its error survive an equal-value re-push', () => {
    const config: RangeDatePickerConfiguration = {
      label: 'Window',
      locale: 'en-US',
      mode: 'range',
      textEntry: true,
      value: null,
    };
    const el = mountDate(config);
    const start = el.querySelector<HTMLInputElement>('[data-dp-input-start]');
    const end = el.querySelector<HTMLInputElement>('[data-dp-input-end]');
    if (!start || !end) throw new Error('range inputs not rendered');
    typeInto(start, '2026-07-09');
    typeInto(end, '2026-07-01');
    keydown(end, 'Enter');
    expect(el.querySelector('[data-dp-error]')).not.toBeNull();
    el.configuration = { ...config };
    expect([start.value, end.value]).toEqual(['2026-07-09', '2026-07-01']);
    expect(el.querySelector('[data-dp-error]')).not.toBeNull();
  });
});
