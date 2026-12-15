/** @vitest-environment jsdom */
// Slider: pushing `disabled: true` mid-drag ends the drag; later pointermoves commit nothing, for
// single and range sliders. The DatePicker counterpart lives in `date-picker.disabled.test.ts`.
import './test-setup.js';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  SliderElement,
  type RangeSliderConfiguration,
  type SingleSliderConfiguration,
} from './slider.js';

beforeAll(() => {
  if (!customElements.get('sb-slider-disabled')) {
    customElements.define('sb-slider-disabled', SliderElement);
  }
});

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function stubTrackRect(track: HTMLElement): void {
  vi.spyOn(track, 'getBoundingClientRect').mockReturnValue({
    bottom: 0,
    height: 0,
    left: 0,
    right: 100,
    top: 0,
    toJSON: () => ({}),
    width: 100,
    x: 0,
    y: 0,
  } as DOMRect);
}

function pointer(track: HTMLElement, type: string, clientX: number): void {
  track.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX, pointerId: 1 }));
}

function trackOf(el: SliderElement): HTMLElement {
  const track = el.querySelector<HTMLElement>('[data-slider-track]');
  if (!track) throw new Error('track not rendered');
  stubTrackRect(track);
  return track;
}

describe('disabling a Slider mid-drag stops commits', () => {
  it('single: a disabled config pushed mid-drag makes pointermove inert', () => {
    const onChange = vi.fn();
    const config: SingleSliderConfiguration = { max: 100, min: 0, onChange, step: 10, value: 40 };
    const el = document.createElement('sb-slider-disabled') as SliderElement;
    document.body.append(el);
    el.configuration = config;
    const track = trackOf(el);
    pointer(track, 'pointerdown', 40);
    onChange.mockClear();
    el.configuration = { ...config, disabled: true };
    pointer(track, 'pointermove', 80);
    expect(onChange).not.toHaveBeenCalled();
    expect(el.querySelector('[data-slider-thumb]')?.hasAttribute('data-dragging')).toBe(false);
  });

  it('range: a disabled config pushed mid-drag makes pointermove inert', () => {
    const onChange = vi.fn();
    const config: RangeSliderConfiguration = {
      max: 100,
      min: 0,
      onChange,
      step: 10,
      value: [20, 60],
    };
    const el = document.createElement('sb-slider-disabled') as SliderElement;
    document.body.append(el);
    el.configuration = config;
    const track = trackOf(el);
    pointer(track, 'pointerdown', 20);
    onChange.mockClear();
    el.configuration = { ...config, disabled: true };
    pointer(track, 'pointermove', 50);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('a still-enabled drag keeps committing (control)', () => {
    const onChange = vi.fn();
    const config: SingleSliderConfiguration = { max: 100, min: 0, onChange, step: 10, value: 40 };
    const el = document.createElement('sb-slider-disabled') as SliderElement;
    document.body.append(el);
    el.configuration = config;
    const track = trackOf(el);
    pointer(track, 'pointerdown', 40);
    pointer(track, 'pointermove', 80);
    expect(onChange).toHaveBeenLastCalledWith(80);
  });
});
