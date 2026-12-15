/** @vitest-environment jsdom */
import './test-setup.js';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { DatePickerElement, type SingleDatePickerConfiguration } from './date-picker.js';

// The calendar's three coupled direction-sensitive behaviours, asserted as a unit:
//   1. the day grid is a `<table role="grid">` whose columns mirror on their own under `dir=rtl`;
//   2. so the grid's horizontal arrows must invert, and `ArrowLeft` still moves focus to the cell
//      on the user's visual left, while `ArrowUp`/`ArrowDown` (weeks), `Home`/`End` (reading
//      order), and `PageUp`/`PageDown` (months) must not;
//   3. the month-navigation chevrons must point the other way, because a "previous month" control
//      at the inline start of a mirrored header is on the visual right. The host catalog's
//      directional `ArrowLeft`/`ArrowRight` entries mirror in CSS, so this file can only pin that
//      the glyph names do not swap and that the mirror hook is present; jsdom has no `:dir()` or
// layout. The mirror itself is measured in a real browser by `gallery-rtl.spec.ts`
//      ("the calendar month-nav chevrons point the right way").
// Every inversion assertion is paired with an explicit block-axis / reading-order guard: a suite
// that only asserted the inversion would pass even if every key had been inverted.

beforeAll(() => {
  if (!customElements.get('sb-date-picker-rtl')) {
    customElements.define('sb-date-picker-rtl', DatePickerElement);
  }
});

afterEach(() => {
  document.body.replaceChildren();
  document.documentElement.removeAttribute('dir');
  vi.restoreAllMocks();
});

interface Mounted {
  el: DatePickerElement;
  onChange: ReturnType<typeof vi.fn>;
  trigger: HTMLButtonElement;
}

function mount(overrides: Partial<SingleDatePickerConfiguration> = {}): Mounted {
  const el = document.createElement('sb-date-picker-rtl') as DatePickerElement;
  document.body.append(el);
  const onChange = vi.fn();
  el.configuration = {
    label: 'Checkpoint date',
    locale: 'en-US',
    onChange,
    value: '2026-06-17',
    ...overrides,
  };
  const trigger = el.querySelector<HTMLButtonElement>('[data-dp-trigger]');
  if (!trigger) throw new Error('date-picker trigger not rendered');
  return { el, onChange, trigger };
}

/** Mount, open the calendar, and return the element with the dialog rendered. */
function open(overrides: Partial<SingleDatePickerConfiguration> = {}): Mounted {
  const mounted = mount(overrides);
  mounted.trigger.click();
  if (!mounted.el.querySelector('[data-dp-dialog]')) throw new Error('dialog did not open');
  return mounted;
}

const focusedDate = (el: DatePickerElement): string | null =>
  el.querySelector<HTMLElement>('[data-dp-day][tabindex="0"]')?.dataset.date ?? null;

const gridKey = (el: DatePickerElement, key: string, init: KeyboardEventInit = {}): void => {
  const target =
    el.querySelector<HTMLElement>('[data-dp-day][tabindex="0"]') ??
    el.querySelector<HTMLElement>('[data-dp-dialog] tbody');
  target?.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key, ...init }));
};

/** The fixture catalog in `test-setup.ts` gives ArrowLeft/ArrowRight distinct `d` path data, which
 * is what makes "which glyph rendered" observable without asserting on a specific chevron shape. */
const glyph = (el: DatePickerElement, selector: string): string | null =>
  el.querySelector(`${selector} svg path`)?.getAttribute('d') ?? null;

describe('date-picker day-grid horizontal arrows under dir=rtl', () => {
  it('ArrowLeft moves focus to the NEXT day (the visually-left cell in a mirrored grid)', () => {
    document.documentElement.setAttribute('dir', 'rtl');
    const { el } = open();
    gridKey(el, 'ArrowLeft');
    expect(focusedDate(el)).toBe('2026-06-18');
  });

  it('ArrowRight moves focus to the PREVIOUS day', () => {
    document.documentElement.setAttribute('dir', 'rtl');
    const { el } = open();
    gridKey(el, 'ArrowRight');
    expect(focusedDate(el)).toBe('2026-06-16');
  });

  it('keeps the ltr mapping when the document has no direction (the default)', () => {
    const { el } = open();
    gridKey(el, 'ArrowRight');
    expect(focusedDate(el)).toBe('2026-06-18');
    gridKey(el, 'ArrowLeft');
    expect(focusedDate(el)).toBe('2026-06-17');
  });

  it('resolves direction per-element, so a `dir="ltr"` island inside an rtl document is not inverted', () => {
    document.documentElement.setAttribute('dir', 'rtl');
    const island = document.createElement('div');
    island.setAttribute('dir', 'ltr');
    document.body.append(island);
    const el = document.createElement('sb-date-picker-rtl') as DatePickerElement;
    island.append(el);
    el.configuration = { label: 'Checkpoint date', locale: 'en-US', value: '2026-06-17' };
    el.querySelector<HTMLButtonElement>('[data-dp-trigger]')!.click();
    gridKey(el, 'ArrowRight');
    expect(focusedDate(el)).toBe('2026-06-18');
  });

  it('re-reads direction on every keystroke, so a runtime direction flip takes effect immediately', () => {
    const { el } = open();
    gridKey(el, 'ArrowRight');
    expect(focusedDate(el)).toBe('2026-06-18');
    document.documentElement.setAttribute('dir', 'rtl');
    gridKey(el, 'ArrowRight');
    expect(focusedDate(el)).toBe('2026-06-17');
  });
});

describe('date-picker BLOCK-axis and reading-order keys are NOT inverted by rtl', () => {
  it('ArrowDown is still +7 days and ArrowUp still −7 under rtl', () => {
    document.documentElement.setAttribute('dir', 'rtl');
    const { el } = open();
    gridKey(el, 'ArrowDown');
    expect(focusedDate(el)).toBe('2026-06-24');
    gridKey(el, 'ArrowUp');
    expect(focusedDate(el)).toBe('2026-06-17');
  });

  it('Home/End still mean first/last day of the week under rtl (reading order, not left/right)', () => {
    document.documentElement.setAttribute('dir', 'rtl');
    const { el } = open();
    // 2026-06-17 is a Wednesday; en-US weeks start on Sunday.
    gridKey(el, 'Home');
    expect(focusedDate(el)).toBe('2026-06-14');
    gridKey(el, 'End');
    expect(focusedDate(el)).toBe('2026-06-20');
  });

  it('PageUp/PageDown still mean previous/next month under rtl', () => {
    document.documentElement.setAttribute('dir', 'rtl');
    const { el } = open();
    gridKey(el, 'PageDown');
    expect(focusedDate(el)).toBe('2026-07-17');
    gridKey(el, 'PageUp');
    expect(focusedDate(el)).toBe('2026-06-17');
  });

  it('Ctrl+PageUp/PageDown still mean previous/next YEAR under rtl', () => {
    document.documentElement.setAttribute('dir', 'rtl');
    const { el } = open();
    gridKey(el, 'PageDown', { ctrlKey: true });
    expect(focusedDate(el)).toBe('2027-06-17');
    gridKey(el, 'PageUp', { ctrlKey: true });
    expect(focusedDate(el)).toBe('2026-06-17');
  });

  it('Alt+ArrowDown on the typed-entry field still OPENS the calendar under rtl', () => {
    // A combobox-open affordance on the block axis — not a grid-navigation key, so it never inverts.
    document.documentElement.setAttribute('dir', 'rtl');
    const { el } = mount({ textEntry: true });
    const input = el.querySelector<HTMLInputElement>('[data-dp-input]');
    expect(input).not.toBeNull();
    input!.dispatchEvent(
      new KeyboardEvent('keydown', { altKey: true, bubbles: true, key: 'ArrowDown' })
    );
    expect(el.querySelector('[data-dp-dialog]')).not.toBeNull();
  });
});

describe('date-picker month-nav chevrons mirror through directional icons under rtl', () => {
  it('renders the SAME glyph names in both directions, each carrying the mirror hook', () => {
    const { el: ltrEl } = open();
    const ltrPrev = glyph(ltrEl, '[data-dp-prev-month]');
    const ltrNext = glyph(ltrEl, '[data-dp-next-month]');
    expect(ltrPrev).not.toBeNull();
    expect(ltrPrev).not.toBe(ltrNext);

    document.documentElement.setAttribute('dir', 'rtl');
    const { el: rtlEl } = open();
    // The names do not swap: a swapped directional glyph would be mirrored a second time and point
    // back the way it came (see date-picker.ts's file header).
    expect(glyph(rtlEl, '[data-dp-prev-month]')).toBe(ltrPrev);
    expect(glyph(rtlEl, '[data-dp-next-month]')).toBe(ltrNext);
    for (const selector of ['[data-dp-prev-month]', '[data-dp-next-month]']) {
      expect(rtlEl.querySelector(`${selector} svg`)).toHaveAttribute('data-icon-directional');
    }
    // The accessible names describe the action, which does not mirror.
    expect(rtlEl.querySelector('[data-dp-prev-month]')).toHaveAttribute(
      'aria-label',
      'Previous month'
    );
    expect(rtlEl.querySelector('[data-dp-next-month]')).toHaveAttribute('aria-label', 'Next month');
  });

  it('the mirrored chevrons still shift the month in the direction their label promises', () => {
    document.documentElement.setAttribute('dir', 'rtl');
    const { el } = open();
    el.querySelector<HTMLButtonElement>('[data-dp-prev-month]')!.click();
    expect(focusedDate(el)).toBe('2026-05-17');
    el.querySelector<HTMLButtonElement>('[data-dp-next-month]')!.click();
    expect(focusedDate(el)).toBe('2026-06-17');
  });
});
