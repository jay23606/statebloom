import './test-setup.js';
// Alt, Ctrl and Meta chords on navigation keys belong to the browser and the system (Alt+Left and
// Cmd+Left are history back). Synthetic events: a real chord would navigate the test page.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { defineDatePicker, type DatePickerElement } from './date-picker.js';
import { defineSlider, type SliderElement } from './slider.js';
import { defineTabs, type TabsElement } from './tabs.js';

beforeAll(() => {
  defineDatePicker();
  defineSlider();
  defineTabs();
});

afterEach(() => {
  document.body.replaceChildren();
});

function press(target: Element, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key, ...init });
  target.dispatchEvent(event);
  return event;
}

function mountTabs(orientation: 'horizontal' | 'vertical'): HTMLElement {
  const el = document.createElement('sb-tabs') as TabsElement;
  document.body.append(el);
  let selected = 'a';
  const configure = (): void => {
    el.configuration = {
      onChange: (value) => {
        selected = value;
        configure();
      },
      orientation,
      selected,
      tabs: ['a', 'b'].map((value) => ({ content: value, value })),
    };
  };
  configure();
  return el.querySelector('button')!;
}

function mountSlider(value: number | readonly [number, number]): HTMLElement {
  const el = document.createElement('sb-slider') as SliderElement;
  document.body.append(el);
  const shared = { max: 100, min: 0, onChange: () => {}, step: 10 };
  el.configuration =
    typeof value === 'number'
      ? { ...shared, value }
      : { ...shared, label: 'Range', lowerLabel: 'From', upperLabel: 'To', value };
  return el.querySelector<HTMLElement>('[role="slider"]')!;
}

function mountCalendar(): HTMLElement {
  const el = document.createElement('sb-date-picker') as DatePickerElement;
  document.body.append(el);
  el.configuration = { label: 'Due', locale: 'en-US', onChange: () => {}, value: '2026-06-17' };
  el.querySelector<HTMLElement>('[data-dp-trigger]')!.click();
  return el.querySelector<HTMLElement>('[data-dp-day][tabindex="0"]')!;
}

const SLIDER_KEYS = [
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'PageUp',
  'PageDown',
  'Home',
  'End',
];

const WIDGETS: ReadonlyArray<{
  readonly keys: readonly string[];
  readonly mount: () => HTMLElement;
  readonly name: string;
}> = [
  {
    keys: ['ArrowLeft', 'ArrowRight', 'Home', 'End'],
    mount: () => mountTabs('horizontal'),
    name: 'tabs',
  },
  { keys: ['ArrowUp', 'ArrowDown'], mount: () => mountTabs('vertical'), name: 'vertical tabs' },
  { keys: SLIDER_KEYS, mount: () => mountSlider(40), name: 'slider' },
  { keys: SLIDER_KEYS, mount: () => mountSlider([20, 60]), name: 'range slider' },
  {
    keys: ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'],
    mount: mountCalendar,
    name: 'date picker calendar',
  },
];

const CHORDS: ReadonlyArray<KeyboardEventInit> = [
  { altKey: true },
  { ctrlKey: true },
  { metaKey: true },
];

describe.each(WIDGETS)('$name', ({ keys, mount }) => {
  it.each(keys)('handles %s alone and leaves its Alt, Ctrl and Meta chords alone', (key) => {
    const target = mount();
    target.focus();
    const before = document.body.innerHTML;
    for (const chord of CHORDS) {
      expect(press(target, key, chord).defaultPrevented).toBe(false);
      expect(document.body.innerHTML).toBe(before);
      expect(document.activeElement).toBe(target);
    }
    expect(press(target, key).defaultPrevented).toBe(true);
  });
});

describe('date picker calendar paging', () => {
  const focusedDate = (): string | undefined =>
    document.querySelector<HTMLElement>('[data-dp-day][tabindex="0"]')?.dataset.date;

  it.each([
    ['PageUp', '2025-06-17'],
    ['PageDown', '2027-06-17'],
  ])('keeps Ctrl+%s as a year step', (key, expected) => {
    expect(press(mountCalendar(), key, { ctrlKey: true }).defaultPrevented).toBe(true);
    expect(focusedDate()).toBe(expected);
  });

  it.each([{ altKey: true }, { metaKey: true }, { altKey: true, ctrlKey: true }])(
    'leaves PageUp with %o alone',
    (chord) => {
      expect(press(mountCalendar(), 'PageUp', chord).defaultPrevented).toBe(false);
      expect(focusedDate()).toBe('2026-06-17');
    }
  );
});
