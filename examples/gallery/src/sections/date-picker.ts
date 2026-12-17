import {
  defineDatePicker,
  type DatePickerConfiguration,
  type DateRange,
} from '@statebloom/ui/date-picker';
import { effect, html, signal, type TemplateResult } from '@statebloom/view/view';
import { live } from '../live.js';
import type { GallerySection } from '../section.js';

const MIN = '2026-01-01';
const MAX = '2026-12-31';

/**
 * An `<sb-date-picker>` whose configuration follows signals. The element renders its own trigger
 * button, so the overlay marker the browser check looks for goes onto it after each render.
 */
function picker(build: () => DatePickerConfiguration): HTMLElement {
  const element = document.createElement('sb-date-picker');
  effect(() => {
    element.configuration = build();
    element.querySelector('[data-dp-trigger]')?.setAttribute('data-gallery-open', '');
  });
  return element;
}

function single(
  title: string,
  configuration: Partial<DatePickerConfiguration> & { label: string }
): TemplateResult {
  const value = signal('');
  return html`<div class="gallery-stack gallery-narrow">
    <h3 class="gallery-label">${title}</h3>
    ${picker(() => ({
      ...configuration,
      mode: undefined,
      onChange: (next: string) => value.set(next),
      value: value(),
    }))}
    ${live(() => html`<p>Selected: ${value() === '' ? 'none' : value()}</p>`)}
  </div>`;
}

function range(
  title: string,
  configuration: { label: string; max?: string; min?: string; textEntry?: boolean }
): TemplateResult {
  const value = signal<DateRange | null>(null);
  return html`<div class="gallery-stack gallery-narrow">
    <h3 class="gallery-label">${title}</h3>
    ${picker(() => ({
      ...configuration,
      mode: 'range',
      onChange: (next: DateRange | null) => value.set(next),
      value: value(),
    }))}
    ${live(() => {
      const current = value();
      return html`<p>Selected: ${current ? `${current.start} to ${current.end}` : 'none'}</p>`;
    })}
  </div>`;
}

export const section: GallerySection = {
  id: 'date-picker',
  title: 'Date picker',
  group: 'Forms',
  module: '@statebloom/ui/date-picker',
  summary:
    'A calendar picker for one date or a range, with optional typed entry in the YYYY-MM-DD format and minimum and maximum dates.',
  keys: [
    { keys: 'Arrow Down, Enter or Space (on the trigger)', action: 'Open the calendar.' },
    {
      keys: 'Alt+Arrow Down (in the text field)',
      action: 'Open the calendar from the typed-entry field.',
    },
    { keys: 'Enter (in the text field)', action: 'Commit the typed YYYY-MM-DD date.' },
    {
      keys: 'Arrow Left / Arrow Right',
      action: 'Move to the previous or next day. Swapped in right-to-left.',
    },
    { keys: 'Arrow Up / Arrow Down', action: 'Move to the previous or next week.' },
    { keys: 'Home / End', action: 'Move to the first or last day of the week.' },
    { keys: 'Page Up / Page Down', action: 'Move to the previous or next month.' },
    {
      keys: 'Ctrl+Page Up / Ctrl+Page Down',
      action: 'Move to the previous or next year; Shift works too.',
    },
    {
      keys: 'Enter or Space (on a day)',
      action: 'Choose the day, commit it and close the calendar.',
    },
    {
      keys: 'Escape',
      action: 'Close the calendar without choosing and return focus to the trigger.',
    },
  ],
  render: () => {
    defineDatePicker(); // registers <sb-date-picker>
    return html`<div class="gallery-grid">
      ${single('Single date', { label: 'Start date' })}
      ${single('Single date, 2026 only', { label: 'Delivery date', min: MIN, max: MAX })}
      ${single('Single date with typed entry', {
        label: 'Due date',
        min: MIN,
        max: MAX,
        textEntry: true,
      })}
      ${range('Date range', { label: 'Report period' })}
      ${range('Date range with typed entry, 2026 only', {
        label: 'Booking dates',
        min: MIN,
        max: MAX,
        textEntry: true,
      })}
    </div>`;
  },
};
