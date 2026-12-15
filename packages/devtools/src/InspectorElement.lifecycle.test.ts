/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineElement, tag } from '@statebloom/view';
import type { InspectionSnapshot, StoreHandle } from '@statebloom/local-first';
import { storeSourceFromHandle } from './store-source.js';
import { InspectorElement } from './InspectorElement.js';

defineElement(tag('inspector'), InspectorElement);

const EMPTY: InspectionSnapshot = { intents: [], conflicts: [], subscriptions: [], traces: [] };
const POLL_MS = 500;

function spyStore() {
  const inspect = vi.fn(async () => EMPTY);
  const handle = { inspect, replay: vi.fn() } as unknown as StoreHandle;
  return { handle, inspect };
}

function mount(handle: StoreHandle): InspectorElement {
  const el = document.createElement(tag('inspector')) as InspectorElement;
  el.storeSource = storeSourceFromHandle(handle);
  document.body.append(el);
  return el;
}

/** Let the in-flight `inspect()` promise settle so the next interval tick is not skipped. */
async function flush(): Promise<void> {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

/** Move the element the way `reconnect()` from `@statebloom/testing` does. */
function reconnect(el: InspectorElement): void {
  el.remove();
  document.body.append(el);
}

describe('InspectorElement lifecycle', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    document.body.querySelectorAll(tag('inspector')).forEach((el) => el.remove());
    vi.useRealTimers();
  });

  it('resumes polling after reconnect while open', async () => {
    const { handle, inspect } = spyStore();
    const el = mount(handle);
    el.open();
    await flush();
    expect(inspect).toHaveBeenCalledTimes(1);

    reconnect(el);
    await flush();
    const afterReconnect = inspect.mock.calls.length;
    vi.advanceTimersByTime(POLL_MS);
    expect(inspect.mock.calls.length).toBeGreaterThan(afterReconnect);
  });

  it('does not poll after reconnect while closed', async () => {
    const { handle, inspect } = spyStore();
    const el = mount(handle);
    reconnect(el);
    await flush();
    vi.advanceTimersByTime(POLL_MS * 4);
    expect(inspect).not.toHaveBeenCalled();
  });

  it('reconnecting twice leaves exactly one poll timer', async () => {
    const { handle, inspect } = spyStore();
    const el = mount(handle);
    el.open();
    reconnect(el);
    reconnect(el);
    await flush();
    inspect.mockClear();
    vi.advanceTimersByTime(POLL_MS);
    expect(inspect).toHaveBeenCalledTimes(1);
  });
});
