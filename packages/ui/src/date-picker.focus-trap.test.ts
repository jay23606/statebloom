/** @vitest-environment jsdom */
// The calendar dialog's focus trap moves focus itself on every Tab and Shift+Tab, so containment
// does not depend on which controls the browser's own Tab visits (#232: with macOS keyboard
// navigation off, Safari's Tab skips the month, preset and Clear buttons and left the calendar for
// the next text field). jsdom has no sequential focus navigation, so whatever focus does after a
// dispatched Tab, the picker did it. `date-picker.focus.browser.test.ts` drives real key presses.
import './test-setup.js';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { defineOverlay, type OverlayElement } from '@statebloom/view/overlays';
import { DatePickerElement } from './date-picker.js';

beforeAll(() => {
  if (!customElements.get('sb-date-picker')) {
    customElements.define('sb-date-picker', DatePickerElement);
  }
});

afterEach(() => {
  document.body.replaceChildren();
});

function tab(init: KeyboardEventInit = {}): boolean {
  const target = document.activeElement ?? document.body;
  const event = new KeyboardEvent('keydown', {
    bubbles: true,
    cancelable: true,
    key: 'Tab',
    ...init,
  });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

const dialogOf = (el: Element): HTMLElement => el.querySelector<HTMLElement>('[data-dp-dialog]')!;

function picker(parent: Element = document.body): DatePickerElement {
  const el = document.createElement('sb-date-picker') as DatePickerElement;
  parent.append(el);
  el.configuration = { label: 'Report period', mode: 'range', value: null };
  return el;
}

function open(el: DatePickerElement): HTMLElement[] {
  el.querySelector<HTMLButtonElement>('[data-dp-trigger]')!.click();
  const dialog = dialogOf(el);
  expect(dialog).not.toBeNull();
  return Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled), [tabindex="0"]'));
}

describe('DatePickerElement focus trap', () => {
  it('claims every Tab inside the calendar and cycles its controls without leaving', () => {
    const before = document.createElement('input');
    document.body.append(before);
    const el = picker();
    document.body.append(document.createElement('input'));
    const stops = open(el);
    expect(stops.length).toBeGreaterThan(2);
    stops[0]!.focus();
    for (let turn = 0; turn < 2 * stops.length; turn++) {
      expect(tab()).toBe(true);
      expect(document.activeElement).toBe(stops[(turn + 1) % stops.length]);
    }
    for (let turn = 0; turn < stops.length; turn++) {
      expect(tab({ shiftKey: true })).toBe(true);
      expect(document.activeElement).toBe(stops.at(-1 - (turn % stops.length)));
    }
    expect(dialogOf(el)).not.toBeNull();
  });

  it('handles Option+Tab (Alt) like Tab and leaves Ctrl+Tab and Cmd+Tab to the browser', () => {
    const el = picker();
    const stops = open(el);
    stops.at(-1)!.focus();
    expect(tab({ altKey: true })).toBe(true);
    expect(document.activeElement).toBe(stops[0]);
    expect(tab({ ctrlKey: true })).toBe(false);
    expect(tab({ metaKey: true })).toBe(false);
    expect(document.activeElement).toBe(stops[0]);
  });

  it('enters the calendar on a Tab pressed with nothing focused', () => {
    const el = picker();
    const stops = open(el);
    (document.activeElement as HTMLElement | null)?.blur();
    expect(tab()).toBe(true);
    expect(document.activeElement).toBe(stops[0]);
  });

  it("keeps the calendar trap ahead of an enclosing modal dialog's trap", () => {
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
        this.setAttribute('open', '');
      };
    }
    defineOverlay('sb-overlay');
    const content = document.createElement('div');
    const overlay = document.createElement('sb-overlay') as OverlayElement;
    document.body.append(overlay);
    overlay.configuration = { content, onClose: () => overlay.remove(), title: 'Move task' };
    const el = picker(content);
    const stops = open(el);
    stops.at(-1)!.focus();
    expect(tab()).toBe(true);
    // The overlay's own trap would have moved on past the calendar, closing it.
    expect(document.activeElement).toBe(stops[0]);
    expect(dialogOf(el)).not.toBeNull();
  });
});
