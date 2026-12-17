/** @vitest-environment jsdom */
// The visible required marker rendered by the shared `fieldLabel()` template into `sb-input`,
// `sb-textarea` and `sb-input-otp`, and the same markup `field()` renders in `@statebloom/view/forms`.
import './test-setup.js';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { InputElement } from './input.js';
import { InputOtpElement } from './input-otp.js';
import { TextareaElement } from './textarea.js';

beforeAll(() => {
  const tags: ReadonlyArray<readonly [string, CustomElementConstructor]> = [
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

type Host = HTMLElement & { configuration: { label: string; required?: boolean } };

const control = {
  'sb-input': 'input',
  'sb-input-otp': 'input',
  'sb-textarea': 'textarea',
} as const;

function mount(tag: keyof typeof control, required: boolean | undefined): Host {
  const el = document.createElement(tag) as Host;
  document.body.append(el);
  el.configuration = { label: 'Email', ...(required === undefined ? {} : { required }) };
  return el;
}

describe.each(Object.keys(control) as Array<keyof typeof control>)('%s required marker', (tag) => {
  it('shows an aria-hidden asterisk inside the label when required', () => {
    const el = mount(tag, true);
    const label = el.querySelector('label')!;
    const marker = label.querySelector('[data-required-marker]')!;
    expect(marker.getAttribute('aria-hidden')).toBe('true');
    expect(marker.textContent).toBe(' *');
    expect(label.textContent).toBe('Email *');
    // The control still carries the native attribute that assistive tech announces.
    expect(el.querySelector(control[tag])!.hasAttribute('required')).toBe(true);
    expect(label.getAttribute('for')).toBe(el.querySelector(control[tag])!.id);
  });

  it.each([false, undefined])('shows no marker when required is %s', (required) => {
    const el = mount(tag, required);
    expect(el.querySelector('[data-required-marker]')).toBeNull();
    expect(el.querySelector('label')!.textContent).toBe('Email');
  });

  it('adds and removes the marker when required changes', () => {
    const el = mount(tag, false);
    el.configuration = { label: 'Email', required: true };
    expect(el.querySelector('[data-required-marker]')).not.toBeNull();
    el.configuration = { label: 'Email', required: false };
    expect(el.querySelector('[data-required-marker]')).toBeNull();
  });
});
