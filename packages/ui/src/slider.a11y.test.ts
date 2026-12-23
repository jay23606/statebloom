import './test-setup.js';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import {
  SliderElement,
  type RangeSliderConfiguration,
  type SingleSliderConfiguration,
} from './slider.js';

beforeAll(() => {
  if (!customElements.get('sb-slider')) {
    customElements.define('sb-slider', SliderElement);
  }
});

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

interface Mounted {
  el: SliderElement;
  onChange: ReturnType<typeof vi.fn>;
  thumb: HTMLElement;
  track: HTMLElement;
}

// `mount()` takes `Partial<SingleSliderConfiguration>`, not `Partial<SliderConfiguration>`:
// `SliderConfiguration` is a discriminated union, and a `Partial` over the whole union types `value`
// as `number | readonly [number, number]`, which is assignable to neither union member on its own.
// Every call site here passes a single-thumb (`value: number`) override; range-mode config lives in
// `mountRange`.
function mount(overrides: Partial<SingleSliderConfiguration> = {}): Mounted {
  const el = document.createElement('sb-slider') as SliderElement;
  document.body.append(el);
  const onChange = vi.fn();
  el.configuration = { max: 100, min: 0, onChange, step: 10, value: 40, ...overrides };
  const thumb = el.querySelector<HTMLElement>('[data-slider-thumb]');
  const track = el.querySelector<HTMLElement>('[data-slider-track]');
  if (!thumb || !track) throw new Error('slider thumb/track not rendered');
  return { el, onChange, thumb, track };
}

const key = (target: HTMLElement, k: string, opts: Partial<KeyboardEventInit> = {}): void =>
  void target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: k, ...opts }));

/** jsdom performs no layout, so `getBoundingClientRect()` is all-zero by default. Stub it so
 * pointer-position math (clientX to value) has a real width/left to compute against. */
function stubTrackRect(track: HTMLElement, left: number, width: number): void {
  vi.spyOn(track, 'getBoundingClientRect').mockReturnValue({
    bottom: 0,
    height: 0,
    left,
    right: left + width,
    top: 0,
    toJSON: () => ({}),
    width,
    x: left,
    y: 0,
  } as DOMRect);
}

describe('SliderElement a11y', () => {
  it('renders role=slider with correct aria-value* and horizontal orientation', () => {
    const { thumb } = mount({ max: 100, min: 0, value: 40 });
    expect(thumb).toHaveAttribute('role', 'slider');
    expect(thumb).toHaveAttribute('aria-valuemin', '0');
    expect(thumb).toHaveAttribute('aria-valuemax', '100');
    expect(thumb).toHaveAttribute('aria-valuenow', '40');
    expect(thumb).toHaveAttribute('aria-orientation', 'horizontal');
    expect(thumb).toHaveAttribute('tabindex', '0');
  });

  it('increments by step on ArrowRight/ArrowUp and decrements on ArrowLeft/ArrowDown', () => {
    const { thumb, onChange } = mount({ step: 10, value: 40 });
    key(thumb, 'ArrowRight');
    expect(onChange).toHaveBeenLastCalledWith(50);
    key(thumb, 'ArrowUp');
    expect(onChange).toHaveBeenLastCalledWith(60);
    key(thumb, 'ArrowLeft');
    expect(onChange).toHaveBeenLastCalledWith(50);
    key(thumb, 'ArrowDown');
    expect(onChange).toHaveBeenLastCalledWith(40);
  });

  it('jumps to min/max on Home/End', () => {
    const { thumb, onChange } = mount({ max: 100, min: 0, value: 40 });
    key(thumb, 'End');
    expect(onChange).toHaveBeenLastCalledWith(100);
    key(thumb, 'Home');
    expect(onChange).toHaveBeenLastCalledWith(0);
  });

  it('uses largeStep (default step*10) on PageUp/PageDown and Shift+Arrow', () => {
    const { thumb, onChange } = mount({ step: 1, value: 40 });
    key(thumb, 'PageUp');
    expect(onChange).toHaveBeenLastCalledWith(50);
    key(thumb, 'PageDown');
    expect(onChange).toHaveBeenLastCalledWith(40);
    key(thumb, 'ArrowRight', { shiftKey: true });
    expect(onChange).toHaveBeenLastCalledWith(50);
  });

  it('honors a configured largeStep override', () => {
    const { thumb, onChange } = mount({ largeStep: 25, step: 1, value: 40 });
    key(thumb, 'PageUp');
    expect(onChange).toHaveBeenLastCalledWith(65);
  });

  it('clamps at min and max — never calls onChange past the bounds', () => {
    const { thumb, onChange } = mount({ max: 100, min: 0, step: 10, value: 100 });
    key(thumb, 'ArrowRight');
    expect(onChange).not.toHaveBeenCalled();
    expect(thumb).toHaveAttribute('aria-valuenow', '100');

    const { thumb: thumb2, onChange: onChange2 } = mount({ max: 100, min: 0, step: 10, value: 0 });
    key(thumb2, 'ArrowLeft');
    expect(onChange2).not.toHaveBeenCalled();
    expect(thumb2).toHaveAttribute('aria-valuenow', '0');
  });

  it('jumps the value to the clicked track position on pointerdown', () => {
    const { track, onChange } = mount({ max: 100, min: 0, step: 10, value: 0 });
    stubTrackRect(track, 0, 200);
    track.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, clientX: 150, pointerId: 1 })
    );
    // 150/200 = 75%, so 75, rounded to the nearest step (10): 80
    expect(onChange).toHaveBeenCalledWith(80);
  });

  it('sets data-dragging during a pointer drag and clears it on pointerup', () => {
    const { track } = mount({ max: 100, min: 0, step: 1, value: 0 });
    stubTrackRect(track, 0, 100);
    track.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, clientX: 10, pointerId: 1 })
    );
    expect(track.querySelector('[data-slider-thumb]')).toHaveAttribute('data-dragging');

    track.dispatchEvent(
      new PointerEvent('pointermove', { bubbles: true, clientX: 60, pointerId: 1 })
    );
    expect(track.querySelector('[data-slider-thumb]')).toHaveAttribute('aria-valuenow', '60');

    track.dispatchEvent(
      new PointerEvent('pointerup', { bubbles: true, clientX: 60, pointerId: 1 })
    );
    expect(track.querySelector('[data-slider-thumb]')).not.toHaveAttribute('data-dragging');
  });

  // `data-dragging`'s only visual signal is `cursor-grabbing` (never rendered by
  // jsdom, and easily occluded by the pointer itself even when it is). The thumb's class string
  // must carry a `forced-colors:` outline treatment keyed off `data-[dragging]` so a mid-drag/
  // post-drag inspection (including a screenshot) has a real channel, independent of cursor shape.
  it('carries a forced-colors outline treatment keyed off data-[dragging] on the thumb class', () => {
    const { thumb } = mount({ max: 100, min: 0, value: 40 });
    const cls = thumb.getAttribute('class') ?? '';
    expect(cls).toContain('forced-colors:data-[dragging]:outline');
    expect(cls).toContain('[outline-color:Highlight]');
    expect(cls).not.toContain('forced-color-adjust');
  });

  it('blocks keyboard and pointer interaction when disabled, and reflects aria-disabled/data-disabled', () => {
    const { thumb, track, onChange } = mount({ disabled: true, value: 40 });
    expect(thumb).toHaveAttribute('aria-disabled', 'true');
    expect(thumb).toHaveAttribute('data-disabled');
    expect(track).toHaveAttribute('data-disabled');
    expect(thumb).toHaveAttribute('tabindex', '-1');

    stubTrackRect(track, 0, 100);
    key(thumb, 'ArrowRight');
    track.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, clientX: 90, pointerId: 1 })
    );
    expect(onChange).not.toHaveBeenCalled();
    expect(thumb).toHaveAttribute('aria-valuenow', '40');
  });

  it('passes aria-label / aria-labelledby through to the thumb', () => {
    const { thumb } = mount({ ariaLabelledby: 'external-label-id', value: 40 });
    expect(thumb).toHaveAttribute('aria-labelledby', 'external-label-id');
    expect(thumb).not.toHaveAttribute('aria-label');

    document.body.replaceChildren();
    const { thumb: thumb2 } = mount({ ariaLabel: 'Volume', value: 40 });
    expect(thumb2).toHaveAttribute('aria-label', 'Volume');
  });

  it('renders a self-owned label associated to the thumb id when `label` is provided', () => {
    const { el, thumb } = mount({ label: 'Volume', value: 40 });
    const label = el.querySelector('label');
    expect(label).not.toBeNull();
    expect(label?.textContent?.trim()).toBe('Volume');
    // `<label for>` does not drive accessible-name computation for a non-native `role="slider"`
    // element (axe-core flags it as nameless), so `aria-labelledby` is the authoritative channel.
    // `for` applies only to labelable form controls, so on a `div[role="slider"]` it would be both
    // invalid HTML (html-validate `valid-for`) and inert. Asserted as an absence so the attribute
    // cannot return; the positive assertion below is what pins the naming.
    expect(label?.hasAttribute('for')).toBe(false);
    expect(label?.id).not.toBe('');
    expect(thumb).toHaveAttribute('aria-labelledby', label!.id);
  });

  // The id is the seam an external label uses; it reaches the thumb through
  // `aria-labelledby`/`ariaLabelledby`, not through `for` (see above).
  it('applies a caller-supplied id to the thumb so an external label can reference it', () => {
    const { thumb } = mount({ id: 'task-edit-progress', value: 40 });
    expect(thumb.id).toBe('task-edit-progress');
  });

  // Guard: a plain single-thumb config must render exactly one `role="slider"` thumb. A change to
  // the discriminated union must not make a `value: number` config render range-mode markup (or
  // vice versa).
  it('a single-thumb `{ value: number }` config renders exactly one role=slider thumb', () => {
    const { el, thumb } = mount({ value: 40 });
    const thumbs = el.querySelectorAll('[role="slider"]');
    expect(thumbs).toHaveLength(1);
    expect(thumbs[0]).toBe(thumb);
    expect(el.querySelectorAll('[data-slider-thumb]')).toHaveLength(1);
    expect(thumb).toHaveAttribute('aria-valuenow', '40');
  });
});

// Two-thumb range mode. `mountRange` mirrors `mount()` above but supplies a `[lower, upper]`
// tuple `value`, which is the element's runtime mode discriminant (`Array.isArray(config.value)`).
interface MountedRange {
  el: SliderElement;
  lower: HTMLElement;
  onChange: ReturnType<typeof vi.fn>;
  track: HTMLElement;
  upper: HTMLElement;
}

function mountRange(overrides: Partial<RangeSliderConfiguration> = {}): MountedRange {
  const el = document.createElement('sb-slider') as SliderElement;
  document.body.append(el);
  const onChange = vi.fn();
  el.configuration = { max: 100, min: 0, onChange, step: 10, value: [20, 60], ...overrides };
  const thumbs = el.querySelectorAll<HTMLElement>('[data-slider-thumb]');
  const track = el.querySelector<HTMLElement>('[data-slider-track]');
  const lower = thumbs[0];
  const upper = thumbs[1];
  if (!lower || !upper || !track) throw new Error('range slider thumbs/track not rendered');
  return { el, lower, onChange, track, upper };
}

describe('SliderElement range mode', () => {
  it('renders two role=slider thumbs with aria-value* reflecting the no-crossover bounds', () => {
    const { lower, upper } = mountRange({ max: 100, min: 0, value: [20, 60] });
    expect(lower).toHaveAttribute('role', 'slider');
    expect(upper).toHaveAttribute('role', 'slider');
    // Lower thumb: full min, but its max is clamped to the upper thumb's current value.
    expect(lower).toHaveAttribute('aria-valuenow', '20');
    expect(lower).toHaveAttribute('aria-valuemin', '0');
    expect(lower).toHaveAttribute('aria-valuemax', '60');
    // Upper thumb: full max, but its min is clamped to the lower thumb's current value.
    expect(upper).toHaveAttribute('aria-valuenow', '60');
    expect(upper).toHaveAttribute('aria-valuemin', '20');
    expect(upper).toHaveAttribute('aria-valuemax', '100');
  });

  it('gives each thumb its own tabindex and id so both are independently keyboard-operable', () => {
    const { lower, upper } = mountRange({ value: [20, 60] });
    expect(lower).toHaveAttribute('tabindex', '0');
    expect(upper).toHaveAttribute('tabindex', '0');
    expect(lower.id).not.toBe(upper.id);
  });

  it('clamps the lower thumb at the upper thumb value on ArrowRight — no crossover', () => {
    const { lower, onChange } = mountRange({ max: 100, min: 0, step: 10, value: [50, 60] });
    key(lower, 'ArrowRight');
    expect(onChange).toHaveBeenLastCalledWith([60, 60]);
    onChange.mockClear();
    // Already pinned at the upper thumb's value — must not exceed it, and must not fire onChange.
    key(lower, 'ArrowRight');
    expect(onChange).not.toHaveBeenCalled();
    expect(lower).toHaveAttribute('aria-valuenow', '60');
  });

  it('clamps the upper thumb at the lower thumb value on ArrowLeft — no crossover', () => {
    const { upper, onChange } = mountRange({ max: 100, min: 0, step: 10, value: [40, 50] });
    key(upper, 'ArrowLeft');
    expect(onChange).toHaveBeenLastCalledWith([40, 40]);
    onChange.mockClear();
    // Already pinned at the lower thumb's value — must not go below it, and must not fire onChange.
    key(upper, 'ArrowLeft');
    expect(onChange).not.toHaveBeenCalled();
    expect(upper).toHaveAttribute('aria-valuenow', '40');
  });

  it('supports the full keyboard model (largeStep/Home/End) independently on each thumb', () => {
    const { lower, upper, onChange } = mountRange({ max: 100, min: 0, step: 1, value: [20, 60] });
    key(lower, 'Home');
    expect(onChange).toHaveBeenLastCalledWith([0, 60]);
    key(upper, 'End');
    expect(onChange).toHaveBeenLastCalledWith([0, 100]);
    key(upper, 'PageDown');
    expect(onChange).toHaveBeenLastCalledWith([0, 90]);
  });

  it('calls onChange with a correctly-ordered [lower, upper] tuple, never crossed', () => {
    const { lower, upper, onChange } = mountRange({ max: 100, min: 0, step: 5, value: [20, 80] });
    key(lower, 'ArrowRight');
    expect(onChange).toHaveBeenLastCalledWith([25, 80]);
    key(upper, 'ArrowLeft');
    expect(onChange).toHaveBeenLastCalledWith([25, 75]);
    for (const call of onChange.mock.calls) {
      const [tuple] = call as [[number, number]];
      expect(tuple[0]).toBeLessThanOrEqual(tuple[1]);
    }
  });

  it('renders the range fill BETWEEN the two thumbs, not from the inline-start edge', () => {
    const { track } = mountRange({ max: 100, min: 0, value: [20, 60] });
    const fill = track.firstElementChild as HTMLElement;
    // The fill is positioned with the logical `inset-inline-start`, not the physical `left`, so it
    // mirrors under `dir=rtl`; the direction-specific behavior is asserted in `slider.rtl.test.ts`.
    expect(fill.style.getPropertyValue('inset-inline-start')).toBe('20%');
    expect(fill.style.width).toBe('40%');
  });

  it('pointerdown on the track moves the NEAREST thumb', () => {
    const { track, onChange } = mountRange({ max: 100, min: 0, step: 10, value: [20, 80] });
    stubTrackRect(track, 0, 100);
    // clientX 5 gives raw value 10, nearer to the lower thumb (20) than the upper (80).
    track.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, clientX: 5, pointerId: 1 })
    );
    expect(onChange).toHaveBeenLastCalledWith([10, 80]);

    document.body.replaceChildren();
    const { track: track2, onChange: onChange2 } = mountRange({
      max: 100,
      min: 0,
      step: 10,
      value: [20, 80],
    });
    stubTrackRect(track2, 0, 100);
    // clientX 90 gives raw value 90, nearer to the upper thumb (80) than the lower (20).
    track2.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, clientX: 90, pointerId: 1 })
    );
    expect(onChange2).toHaveBeenLastCalledWith([20, 90]);
  });

  it('blocks keyboard interaction on both thumbs when disabled', () => {
    const { lower, upper, onChange } = mountRange({ disabled: true, value: [20, 60] });
    expect(lower).toHaveAttribute('tabindex', '-1');
    expect(upper).toHaveAttribute('tabindex', '-1');
    key(lower, 'ArrowRight');
    key(upper, 'ArrowLeft');
    expect(onChange).not.toHaveBeenCalled();
  });
});

/** The accessible name a screen reader computes for a thumb, for the two forms this element uses:
 * `aria-label`, or `aria-labelledby` ids resolved in order (a thumb referencing itself contributes
 * its own `aria-label`). */
function accessibleName(thumb: HTMLElement): string {
  const ids = thumb.getAttribute('aria-labelledby');
  if (!ids) return thumb.getAttribute('aria-label') ?? '';
  return ids
    .split(' ')
    .map((id) => {
      const target = document.getElementById(id);
      return target === thumb ? thumb.getAttribute('aria-label') : target?.textContent?.trim();
    })
    .join(' ');
}

describe('SliderElement range thumb names and value text', () => {
  it('names the two thumbs apart, after the slider name, whichever way the slider is named', () => {
    const byLabel = mountRange({ ariaLabel: 'Price' });
    expect(accessibleName(byLabel.lower)).toBe('Price Minimum');
    expect(accessibleName(byLabel.upper)).toBe('Price Maximum');

    const byOwnLabel = mountRange({ label: 'Price' });
    expect(accessibleName(byOwnLabel.lower)).toBe('Price Minimum');
    expect(accessibleName(byOwnLabel.upper)).toBe('Price Maximum');

    const external = document.createElement('span');
    external.id = 'price-heading';
    external.textContent = 'Price';
    document.body.append(external);
    const byExternal = mountRange({ ariaLabelledby: 'price-heading' });
    expect(accessibleName(byExternal.lower)).toBe('Price Minimum');
    expect(accessibleName(byExternal.upper)).toBe('Price Maximum');

    expect(accessibleName(mountRange().lower)).toBe('Minimum');
  });

  it('uses the caller supplied thumb copy', () => {
    const { lower, upper } = mountRange({
      ariaLabel: 'Prix',
      lowerLabel: 'minimum',
      upperLabel: 'maximum',
    });
    expect(accessibleName(lower)).toBe('Prix minimum');
    expect(accessibleName(upper)).toBe('Prix maximum');
  });

  it('computes aria-valuetext per thumb from its value and index', () => {
    const valueText = vi.fn(
      (value: number, index: 0 | 1) => `${index === 0 ? 'from' : 'to'} $${value}`
    );
    const { lower, upper } = mountRange({ value: [20, 60], valueText });
    expect(lower).toHaveAttribute('aria-valuetext', 'from $20');
    expect(upper).toHaveAttribute('aria-valuetext', 'to $60');
    key(lower, 'ArrowRight');
    expect(lower).toHaveAttribute('aria-valuetext', 'from $30');
    expect(upper).toHaveAttribute('aria-valuetext', 'to $60');
  });

  it('omits aria-valuetext in range mode without valueText', () => {
    const { lower, upper } = mountRange();
    expect(lower).not.toHaveAttribute('aria-valuetext');
    expect(upper).not.toHaveAttribute('aria-valuetext');
  });

  it('keeps a single slider valueText as a string and also takes a function', () => {
    expect(mount({ valueText: 'Forty' }).thumb).toHaveAttribute('aria-valuetext', 'Forty');
    expect(mount({ value: 40, valueText: (v) => `${v}%` }).thumb).toHaveAttribute(
      'aria-valuetext',
      '40%'
    );
  });
});

describe('SliderElement marks/ticks', () => {
  it('renders one tick per mark, positioned by value, aria-hidden and pointer-events-none', () => {
    const { el } = mount({
      marks: [{ value: 0 }, { value: 50 }, { value: 100 }],
      max: 100,
      min: 0,
      value: 50,
    });
    const wrapper = el.querySelector('[data-slider-marks]');
    expect(wrapper).toHaveAttribute('aria-hidden', 'true');
    expect(wrapper?.className).toContain('pointer-events-none');

    const marks = el.querySelectorAll<HTMLElement>('[data-slider-mark]');
    expect(marks).toHaveLength(3);
    // Marks use the logical `inset-inline-start` too (see the range-fill test above).
    expect(marks[0]?.style.getPropertyValue('inset-inline-start')).toBe('0%');
    expect(marks[1]?.style.getPropertyValue('inset-inline-start')).toBe('50%');
    expect(marks[2]?.style.getPropertyValue('inset-inline-start')).toBe('100%');
  });

  it('renders a label under a mark only when one is provided', () => {
    const { el } = mount({
      marks: [{ label: 'Low', value: 0 }, { value: 50 }, { label: 'High', value: 100 }],
      max: 100,
      min: 0,
      value: 50,
    });
    const labels = el.querySelectorAll<HTMLElement>('[data-slider-mark-label]');
    expect(labels).toHaveLength(2);
    expect(labels[0]?.textContent).toBe('Low');
    expect(labels[1]?.textContent).toBe('High');
  });

  it('renders no marks wrapper when `marks` is omitted (the default)', () => {
    const { el } = mount({ value: 40 });
    expect(el.querySelector('[data-slider-marks]')).toBeNull();
  });

  it('renders marks in range mode too', () => {
    const { el } = mountRange({
      marks: [{ value: 25 }, { value: 75 }],
      max: 100,
      min: 0,
      value: [20, 80],
    });
    expect(el.querySelectorAll('[data-slider-mark]')).toHaveLength(2);
  });
});

const down = (track: HTMLElement, clientX: number): void =>
  void track.dispatchEvent(
    new PointerEvent('pointerdown', { bubbles: true, clientX, pointerId: 1 })
  );
const moveTo = (track: HTMLElement, clientX: number): void =>
  void track.dispatchEvent(
    new PointerEvent('pointermove', { bubbles: true, clientX, pointerId: 1 })
  );
const up = (track: HTMLElement): void =>
  void track.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 }));

describe('SliderElement pointer quantization', () => {
  afterEach(() => {
    document.documentElement.removeAttribute('dir');
  });

  it('snaps relative to min so min/max and odd grid values are reachable (LTR)', () => {
    const { thumb, track, onChange } = mount({ max: 9, min: 1, step: 2, value: 5 });
    stubTrackRect(track, 0, 80);
    down(track, 0);
    expect(onChange).toHaveBeenLastCalledWith(1);
    expect(thumb).toHaveAttribute('aria-valuenow', '1');
    moveTo(track, 40); // raw 5
    expect(thumb).toHaveAttribute('aria-valuenow', '5');
    moveTo(track, 50); // raw 6.0: nearest grid values 5 / 7, a tie rounds up to 7
    expect(thumb).toHaveAttribute('aria-valuenow', '7');
    moveTo(track, 80);
    expect(onChange).toHaveBeenLastCalledWith(9);
    expect(thumb).toHaveAttribute('aria-valuenow', '9');
    up(track);
    // Keyboard agrees with the pointer grid.
    key(thumb, 'ArrowLeft');
    expect(thumb).toHaveAttribute('aria-valuenow', '7');
  });

  it('min-relative snapping mirrors under RTL', () => {
    document.documentElement.setAttribute('dir', 'rtl');
    const { thumb, track, onChange } = mount({ max: 9, min: 1, step: 2, value: 5 });
    stubTrackRect(track, 0, 80);
    down(track, 80); // under RTL the inline-start edge is the right edge, so this is min
    expect(onChange).toHaveBeenLastCalledWith(1);
    expect(thumb).toHaveAttribute('aria-valuenow', '1');
    moveTo(track, 0);
    expect(onChange).toHaveBeenLastCalledWith(9);
    expect(thumb).toHaveAttribute('aria-valuenow', '9');
  });

  it('range sliders use the same min-relative grid', () => {
    const { lower, upper, track, onChange } = mountRange({
      max: 9,
      min: 1,
      step: 2,
      value: [3, 7],
    });
    stubTrackRect(track, 0, 80);
    down(track, 0);
    expect(onChange).toHaveBeenLastCalledWith([1, 7]);
    expect(lower).toHaveAttribute('aria-valuenow', '1');
    up(track);
    down(track, 80);
    expect(onChange).toHaveBeenLastCalledWith([1, 9]);
    expect(upper).toHaveAttribute('aria-valuenow', '9');
  });

  it('decimal steps emit canonical values in callbacks and ARIA', () => {
    const { thumb, track, onChange } = mount({ max: 1, min: 0, step: 0.1, value: 0 });
    stubTrackRect(track, 0, 100);
    down(track, 30);
    expect(onChange).toHaveBeenLastCalledWith(0.3);
    expect(thumb).toHaveAttribute('aria-valuenow', '0.3');
    moveTo(track, 70);
    expect(onChange).toHaveBeenLastCalledWith(0.7);
    expect(thumb).toHaveAttribute('aria-valuenow', '0.7');
    moveTo(track, 100);
    expect(onChange).toHaveBeenLastCalledWith(1);
  });

  it('keeps configured precision (fine steps, decimal min)', () => {
    const { thumb, track, onChange } = mount({ max: 1, min: 0.005, step: 0.01, value: 0.505 });
    stubTrackRect(track, 0, 1000);
    down(track, 300);
    // raw ≈ 0.3 snaps to the grid 0.005 + n*0.01 at 0.305 (precision of 3 decimals preserved).
    expect(onChange).toHaveBeenLastCalledWith(0.305);
    expect(thumb).toHaveAttribute('aria-valuenow', '0.305');
  });

  it('range decimal steps emit canonical tuples', () => {
    const { track, onChange } = mountRange({ max: 1, min: 0, step: 0.1, value: [0, 1] });
    stubTrackRect(track, 0, 100);
    down(track, 30);
    expect(onChange).toHaveBeenLastCalledWith([0.3, 1]);
  });

  it('disabled sliders ignore pointer input', () => {
    const { track, onChange } = mount({ disabled: true, max: 9, min: 1, step: 2, value: 5 });
    stubTrackRect(track, 0, 80);
    down(track, 0);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('SliderElement coincident range thumbs', () => {
  afterEach(() => {
    document.documentElement.removeAttribute('dir');
  });

  const aria = (...thumbs: HTMLElement[]): (string | null)[] =>
    thumbs.map((t) => t.getAttribute('aria-valuenow'));

  it('click and drag toward higher values moves the upper thumb off [0,0]', () => {
    const { lower, upper, track, onChange } = mountRange({
      max: 100,
      min: 0,
      step: 1,
      value: [0, 0],
    });
    stubTrackRect(track, 0, 100);
    down(track, 80);
    expect(onChange).toHaveBeenLastCalledWith([0, 80]);
    expect(aria(lower, upper)).toEqual(['0', '80']);
    moveTo(track, 90);
    expect(onChange).toHaveBeenLastCalledWith([0, 90]);
    expect(aria(lower, upper)).toEqual(['0', '90']);
    up(track);
  });

  it('a collapsed midpoint pair expands upward or downward from a click', () => {
    const a = mountRange({ max: 100, min: 0, step: 1, value: [50, 50] });
    stubTrackRect(a.track, 0, 100);
    down(a.track, 70);
    expect(a.onChange).toHaveBeenLastCalledWith([50, 70]);
    document.body.replaceChildren();
    const b = mountRange({ max: 100, min: 0, step: 1, value: [50, 50] });
    stubTrackRect(b.track, 0, 100);
    down(b.track, 30);
    expect(b.onChange).toHaveBeenLastCalledWith([30, 50]);
    expect(aria(b.lower, b.upper)).toEqual(['30', '50']);
  });

  it('a gesture beginning exactly on the overlapping thumbs expands either way', () => {
    const a = mountRange({ max: 100, min: 0, step: 1, value: [50, 50] });
    stubTrackRect(a.track, 0, 100);
    down(a.track, 50);
    expect(a.onChange).not.toHaveBeenCalled();
    moveTo(a.track, 50);
    expect(a.onChange).not.toHaveBeenCalled();
    moveTo(a.track, 60);
    expect(a.onChange).toHaveBeenLastCalledWith([50, 60]);
    moveTo(a.track, 75);
    expect(a.onChange).toHaveBeenLastCalledWith([50, 75]);
    moveTo(a.track, 40); // upper thumb cannot cross below lower
    expect(a.onChange).toHaveBeenLastCalledWith([50, 50]);
    up(a.track);

    document.body.replaceChildren();
    const b = mountRange({ max: 100, min: 0, step: 1, value: [50, 50] });
    stubTrackRect(b.track, 0, 100);
    down(b.track, 50);
    moveTo(b.track, 35);
    expect(b.onChange).toHaveBeenLastCalledWith([35, 50]);
    expect(aria(b.lower, b.upper)).toEqual(['35', '50']);
    up(b.track);
  });

  it('RTL mirrors the geometry but keeps value-space semantics', () => {
    document.documentElement.setAttribute('dir', 'rtl');
    const a = mountRange({ max: 100, min: 0, step: 1, value: [0, 0] });
    stubTrackRect(a.track, 0, 100);
    down(a.track, 20); // 20px from the right edge: value 80
    expect(a.onChange).toHaveBeenLastCalledWith([0, 80]);
    expect(aria(a.lower, a.upper)).toEqual(['0', '80']);
    up(a.track);

    document.body.replaceChildren();
    const b = mountRange({ max: 100, min: 0, step: 1, value: [50, 50] });
    stubTrackRect(b.track, 0, 100);
    down(b.track, 50);
    moveTo(b.track, 40); // physically left = higher value under RTL
    expect(b.onChange).toHaveBeenLastCalledWith([50, 60]);
    moveTo(b.track, 70); // lower value: upper thumb collapses back; lower is not dragged
    expect(b.onChange).toHaveBeenLastCalledWith([50, 50]);
    up(b.track);

    document.body.replaceChildren();
    const c = mountRange({ max: 100, min: 0, step: 1, value: [50, 50] });
    stubTrackRect(c.track, 0, 100);
    down(c.track, 50);
    moveTo(c.track, 60); // physically right = lower value under RTL
    expect(c.onChange).toHaveBeenLastCalledWith([40, 50]);
  });

  it('non-coincident selection, no-crossover, keyboard and disabled still hold', () => {
    const { lower, upper, track, onChange } = mountRange({
      max: 100,
      min: 0,
      step: 10,
      value: [20, 80],
    });
    stubTrackRect(track, 0, 100);
    down(track, 90);
    expect(onChange).toHaveBeenLastCalledWith([20, 90]);
    moveTo(track, 0); // dragged upper thumb stops at the lower thumb
    expect(onChange).toHaveBeenLastCalledWith([20, 20]);
    up(track);
    key(upper, 'ArrowRight');
    expect(onChange).toHaveBeenLastCalledWith([20, 30]);
    expect(aria(lower, upper)).toEqual(['20', '30']);

    document.body.replaceChildren();
    const d = mountRange({ disabled: true, value: [0, 0] });
    stubTrackRect(d.track, 0, 100);
    down(d.track, 80);
    expect(d.onChange).not.toHaveBeenCalled();
  });
});

// The override contract (§2/§9): the consumer `class` goes through `cn`, so with the merge entry
// loaded (`test-setup.ts` loads it, as a host does at boot) a conflicting utility replaces the
// track's own instead of both landing on the element.
describe('SliderElement class override', () => {
  it('a conflicting consumer class replaces the track default, single and range', () => {
    for (const { track } of [mount({ class: 'h-3' }), mountRange({ class: 'h-3' })]) {
      expect(track.classList.contains('h-3')).toBe(true);
      expect(track.classList.contains('h-2')).toBe(false);
    }
  });
});

describe('SliderElement — external label (#399)', () => {
  it('is named through ariaLabelledby; a `<label for>` cannot label the thumb', async () => {
    const label = document.createElement('label');
    label.id = 'volume-label';
    label.htmlFor = 'volume-thumb';
    label.textContent = 'Volume';
    document.body.append(label);
    mount({ ariaLabelledby: 'volume-label', id: 'volume-thumb' });

    expect(label.control).toBeNull();
    await expect.element(page.getByRole('slider', { name: 'Volume' })).toBeInTheDocument();
  });
});
