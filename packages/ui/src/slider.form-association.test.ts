/** @vitest-environment jsdom */
// `sb-slider` is form-associated. A named slider submits its current value (a single thumb as
// `name`, a range as `name-lower` / `name-upper`), restores its initial value on form reset, and
// honours form-level disabling. See `date-picker.form-association.test.ts` for why the form
// internals are recorded rather than read back through `FormData` in jsdom.
import './test-setup.js';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SliderElement,
  type RangeSliderConfiguration,
  type SingleSliderConfiguration,
} from './slider.js';

const recorded = new WeakMap<HTMLElement, { value: File | FormData | string | null }>();

beforeAll(() => {
  if (!customElements.get('sb-slider-form')) {
    customElements.define('sb-slider-form', SliderElement);
  }
});

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'attachInternals').mockImplementation(function (
    this: HTMLElement
  ) {
    const state: { value: File | FormData | string | null } = { value: null };
    recorded.set(this, state);
    return {
      form: this.closest('form'),
      setFormValue: (value: File | FormData | string | null): void => {
        state.value = value;
      },
      setValidity: (): void => {},
    } as unknown as ElementInternals;
  });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function mountSlider(config: SingleSliderConfiguration | RangeSliderConfiguration): SliderElement {
  const form = document.createElement('form');
  document.body.append(form);
  const el = document.createElement('sb-slider-form') as SliderElement;
  form.append(el);
  el.configuration = config;
  return el;
}

function formValue(el: SliderElement): File | FormData | string | null {
  const state = recorded.get(el);
  if (!state) throw new Error('attachInternals was never called');
  return state.value;
}

function entries(el: SliderElement): Array<[string, string]> {
  const value = formValue(el);
  if (Object.prototype.toString.call(value) !== '[object FormData]') {
    throw new Error('expected a FormData form value');
  }
  const form = value as FormData;
  return [...form.entries()].map(([name, entry]) => [name, String(entry)]);
}

function thumb(el: SliderElement, index = 0): HTMLElement {
  const node = el.querySelectorAll<HTMLElement>('[data-slider-thumb]')[index];
  if (!node) throw new Error('thumb not rendered');
  return node;
}

function key(target: HTMLElement, k: string): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: k }));
}

describe('Slider form association', () => {
  it('a named slider submits its value under `name`', () => {
    const el = mountSlider({ label: 'Progress', name: 'progress', value: 20 });
    expect(SliderElement.formAssociated).toBe(true);
    expect(el.getAttribute('name')).toBe('progress');
    expect(formValue(el)).toBe('20');
  });

  it('a keyboard change updates the submitted value', () => {
    const el = mountSlider({ label: 'Progress', name: 'progress', step: 5, value: 20 });
    key(thumb(el), 'ArrowRight');
    expect(formValue(el)).toBe('25');
  });

  it('an unnamed slider contributes nothing', () => {
    const el = mountSlider({ label: 'Progress', value: 20 });
    expect(el.hasAttribute('name')).toBe(false);
    expect(formValue(el)).toBeNull();
  });

  it('a range slider submits `name-lower` / `name-upper`', () => {
    const el = mountSlider({ label: 'Window', name: 'window', step: 5, value: [20, 60] });
    expect(entries(el)).toEqual([
      ['window-lower', '20'],
      ['window-upper', '60'],
    ]);
    key(thumb(el, 1), 'ArrowRight');
    expect(entries(el)).toEqual([
      ['window-lower', '20'],
      ['window-upper', '65'],
    ]);
  });

  it('form reset restores the initial value and tells onChange', () => {
    const onChange = vi.fn();
    const el = mountSlider({ label: 'Progress', name: 'progress', onChange, step: 5, value: 20 });
    key(thumb(el), 'ArrowRight');
    onChange.mockClear();
    el.formResetCallback();
    expect(formValue(el)).toBe('20');
    expect(thumb(el).getAttribute('aria-valuenow')).toBe('20');
    expect(onChange).toHaveBeenCalledExactlyOnceWith(20);
  });

  it('form reset restores an initial range', () => {
    const onChange = vi.fn();
    const el = mountSlider({ label: 'W', name: 'w', onChange, step: 5, value: [20, 60] });
    key(thumb(el, 0), 'ArrowRight');
    onChange.mockClear();
    el.formResetCallback();
    expect(entries(el)).toEqual([
      ['w-lower', '20'],
      ['w-upper', '60'],
    ]);
    expect(onChange).toHaveBeenCalledExactlyOnceWith([20, 60]);
  });

  it('formDisabledCallback makes the thumb inert', () => {
    const onChange = vi.fn();
    const el = mountSlider({ label: 'Progress', name: 'progress', onChange, step: 5, value: 20 });
    el.formDisabledCallback(true);
    expect(thumb(el).getAttribute('aria-disabled')).toBe('true');
    key(thumb(el), 'ArrowRight');
    expect(onChange).not.toHaveBeenCalled();
    el.formDisabledCallback(false);
    key(thumb(el), 'ArrowRight');
    expect(onChange).toHaveBeenCalledWith(25);
  });
});

describe('sb-slider disabled configuration', () => {
  it('a disabled named single slider passes null to setFormValue, then the value again', () => {
    const config = { label: 'P', name: 'progress', step: 5, value: 20 };
    const el = mountSlider({ ...config, disabled: true });
    expect(formValue(el)).toBeNull();
    el.configuration = { ...config, disabled: false };
    expect(formValue(el)).toBe('20');
  });

  it('a disabled named range slider passes null to setFormValue', () => {
    const config = { label: 'W', name: 'w', step: 5, value: [20, 60] as [number, number] };
    const el = mountSlider({ ...config, disabled: true });
    expect(formValue(el)).toBeNull();
    el.configuration = { ...config, disabled: false };
    expect(entries(el)).toEqual([
      ['w-lower', '20'],
      ['w-upper', '60'],
    ]);
  });
});

describe('sb-slider thumb data-name', () => {
  const thumbNames = (el: SliderElement): Array<string | null> =>
    Array.from(el.querySelectorAll('[data-slider-thumb]'), (t) => t.getAttribute('data-name'));

  it('carries configuration.name when the host has no name of its own', () => {
    const el = mountSlider({ label: 'P', name: 'progress', value: 20 });
    expect(thumbNames(el)).toEqual(['progress']);
  });

  it('carries the host name that wins over configuration.name, and follows later changes', () => {
    const el = document.createElement('sb-slider-form') as SliderElement;
    document.body.append(el);
    el.setAttribute('name', 'host');
    el.configuration = { label: 'P', name: 'config', value: 20 };
    expect(thumbNames(el)).toEqual(['host']);
    el.setAttribute('name', 'renamed');
    expect(thumbNames(el)).toEqual(['renamed']);
    el.removeAttribute('name');
    expect(thumbNames(el)).toEqual(['config']);
  });

  it('puts the host name on both thumbs of a range', () => {
    const el = document.createElement('sb-slider-form') as SliderElement;
    document.body.append(el);
    el.setAttribute('name', 'host');
    el.configuration = { label: 'W', name: 'config', value: [20, 60] };
    expect(thumbNames(el)).toEqual(['host', 'host']);
  });

  it('has no data-name when nothing is submitted', () => {
    const el = mountSlider({ label: 'P', value: 20 });
    expect(thumbNames(el)).toEqual([null]);
  });
});
