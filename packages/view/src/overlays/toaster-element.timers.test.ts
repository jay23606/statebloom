/** @vitest-environment jsdom */
// Timer holds on a toast that need no layout: a hidden document stops the timers and they go on with
// the time they had left, and a touch or pen press holds a toast until a grace period after the lift.
// (Hover and keyboard-focus holds are in `toaster-element.a11y.test.ts`.)
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToasterElement } from './toaster-element.js';
import { toast } from './toast.js';

beforeAll(() => {
  if (!customElements.get('sb-toaster')) {
    customElements.define('sb-toaster', ToasterElement);
  }
});

function mount(): ToasterElement {
  const el = document.createElement('sb-toaster') as ToasterElement;
  document.body.append(el);
  return el;
}

const statusOf = (el: ToasterElement): HTMLElement | null => el.querySelector('[role="status"]');

let visibility: DocumentVisibilityState = 'visible';

function setVisibility(state: DocumentVisibilityState): void {
  visibility = state;
  document.dispatchEvent(new Event('visibilitychange'));
}

function pointer(el: HTMLElement, type: string, pointerType: string): void {
  const event = new Event(type, { bubbles: true });
  Object.defineProperty(event, 'pointerType', { value: pointerType });
  el.dispatchEvent(event);
}

beforeEach(() => {
  vi.useFakeTimers();
  visibility = 'visible';
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
});

afterEach(() => {
  delete (document as { visibilityState?: unknown }).visibilityState;
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe('ToasterElement — hidden document', () => {
  it('stops a running timer while hidden and resumes with the time it had left', () => {
    const el = mount();
    toast.success('Saved');
    vi.advanceTimersByTime(3000);

    setVisibility('hidden');
    vi.advanceTimersByTime(60_000);
    expect(statusOf(el)).not.toBeNull();

    setVisibility('visible');
    vi.advanceTimersByTime(1999);
    expect(statusOf(el)).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(statusOf(el)).toBeNull();
  });

  it('starts a toast shown while hidden with its full duration once visible', () => {
    const el = mount();
    setVisibility('hidden');
    toast.success('Saved');
    vi.advanceTimersByTime(60_000);
    expect(statusOf(el)).not.toBeNull();

    setVisibility('visible');
    vi.advanceTimersByTime(4999);
    expect(statusOf(el)).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(statusOf(el)).toBeNull();
  });

  it('keeps a hover hold across a hide and show', () => {
    const el = mount();
    toast.success('Saved');
    statusOf(el)!.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    setVisibility('hidden');
    setVisibility('visible');
    vi.advanceTimersByTime(60_000);
    expect(statusOf(el)).not.toBeNull();
  });
});

describe('ToasterElement — touch and pen', () => {
  it('holds a toast while a finger is on it and for a grace period after the lift', () => {
    const el = mount();
    toast.success('Saved');
    vi.advanceTimersByTime(4000);

    pointer(statusOf(el)!, 'pointerdown', 'touch');
    vi.advanceTimersByTime(60_000);
    expect(statusOf(el)).not.toBeNull();

    pointer(statusOf(el)!, 'pointerup', 'touch');
    vi.advanceTimersByTime(2999);
    expect(statusOf(el)).not.toBeNull();
    // The grace period ends and the full duration starts again.
    vi.advanceTimersByTime(1 + 4999);
    expect(statusOf(el)).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(statusOf(el)).toBeNull();
  });

  it('holds a toast for a pen and for a cancelled touch', () => {
    const el = mount();
    toast.success('Saved');
    pointer(statusOf(el)!, 'pointerdown', 'pen');
    vi.advanceTimersByTime(60_000);
    expect(statusOf(el)).not.toBeNull();
    pointer(statusOf(el)!, 'pointercancel', 'pen');
    vi.advanceTimersByTime(3000 + 5000);
    expect(statusOf(el)).toBeNull();
  });

  it('a second touch during the grace period holds it again', () => {
    const el = mount();
    toast.success('Saved');
    pointer(statusOf(el)!, 'pointerdown', 'touch');
    pointer(statusOf(el)!, 'pointerup', 'touch');
    vi.advanceTimersByTime(2000);
    pointer(statusOf(el)!, 'pointerdown', 'touch');
    vi.advanceTimersByTime(60_000);
    expect(statusOf(el)).not.toBeNull();
  });

  it('a mouse press does not hold the toast', () => {
    const el = mount();
    toast.success('Saved');
    pointer(statusOf(el)!, 'pointerdown', 'mouse');
    pointer(statusOf(el)!, 'pointerup', 'mouse');
    vi.advanceTimersByTime(5000);
    expect(statusOf(el)).toBeNull();
  });
});
