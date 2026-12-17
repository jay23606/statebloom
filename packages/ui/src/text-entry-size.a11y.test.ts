/** @vitest-environment jsdom */
// iOS Safari zooms the page when a focused text field computes below 16px. Every text-entry control
// is `text-base` (16px) below the `md` breakpoint and `md:text-sm` above it. A computed-size check
// needs a real engine with the generated stylesheet; this pins the classes that produce it.
import './test-setup.js';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { DatePickerElement } from './date-picker.js';
import { InputElement } from './input.js';
import { InputOtpElement } from './input-otp.js';
import { TextareaElement } from './textarea.js';

beforeAll(() => {
  const tags: ReadonlyArray<readonly [string, CustomElementConstructor]> = [
    ['sb-date-picker', DatePickerElement],
    ['sb-input', InputElement],
    ['sb-input-otp', InputOtpElement],
    ['sb-textarea', TextareaElement],
  ];
  for (const [tag, ctor] of tags) {
    if (!customElements.get(tag)) customElements.define(tag, ctor);
  }
});

afterEach(() => {
  document.body.replaceChildren();
});

type Host = HTMLElement & { configuration: unknown };

function mount(tag: string, configuration: unknown): Host {
  const el = document.createElement(tag) as Host;
  document.body.append(el);
  el.configuration = configuration;
  return el;
}

function expectSixteenBelowMd(el: Element | null): void {
  expect(el).not.toBeNull();
  const classes = (el!.getAttribute('class') ?? '').split(/\s+/);
  expect(classes).toContain('text-base');
  expect(classes).toContain('md:text-sm');
  expect(classes).not.toContain('text-sm');
}

describe('text-entry classes are 16px below md', () => {
  it('sb-input, with and without an addon', () => {
    expectSixteenBelowMd(mount('sb-input', { label: 'Name' }).querySelector('input'));
    expectSixteenBelowMd(
      mount('sb-input', {
        label: 'Name',
        suffixAddon: { content: 'kg', kind: 'text' },
      }).querySelector('input')
    );
  });

  it('sb-textarea', () => {
    expectSixteenBelowMd(mount('sb-textarea', { label: 'Notes' }).querySelector('textarea'));
  });

  it('the invisible input of sb-input-otp, at 16px at every width', () => {
    // Its text is transparent (the boxes draw the digits), so there is no `md:text-sm` step down.
    const classes = (
      mount('sb-input-otp', { label: 'Code' }).querySelector('input')!.getAttribute('class') ?? ''
    ).split(/\s+/);
    expect(classes).toContain('text-base');
    expect(classes).not.toContain('text-sm');
  });

  it('the date picker trigger, the entry input and the range entry inputs', () => {
    expectSixteenBelowMd(
      mount('sb-date-picker', { label: 'Date' }).querySelector('[data-dp-trigger]')
    );
    expectSixteenBelowMd(
      mount('sb-date-picker', { label: 'Date', textEntry: true }).querySelector('[data-dp-input]')
    );
    const range = mount('sb-date-picker', {
      label: 'Dates',
      mode: 'range',
      textEntry: true,
      value: null,
    });
    const inputs = range.querySelectorAll('[data-dp-input]');
    expect(inputs).toHaveLength(2);
    for (const input of inputs) expectSixteenBelowMd(input);
  });
});
