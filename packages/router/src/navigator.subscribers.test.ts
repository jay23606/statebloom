// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createMemoryNavigator,
  createNavigationApiNavigator,
  type RouterNavigator,
} from './navigator.js';
import { createTestHistoryNavigator } from './navigator.test.support.js';

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

function fakeNavigation(initialUrl: string) {
  let url = initialUrl;
  const handlers: Record<string, ((e: unknown) => void)[]> = {};
  return {
    get currentEntry() {
      return { url, key: 'k', getState: () => null };
    },
    navigate: (to: string) => {
      url = new URL(to, initialUrl).href;
      (handlers['currententrychange'] ?? []).forEach((h) => h({}));
    },
    addEventListener: (type: string, cb: (e: unknown) => void) => {
      (handlers[type] ??= []).push(cb);
    },
  };
}

const makers: Record<string, () => RouterNavigator> = {
  memory: () => createMemoryNavigator(['/']),
  history: () => {
    window.history.replaceState(null, '', '/');
    return createTestHistoryNavigator();
  },
  navigationApi: () =>
    createNavigationApiNavigator(fakeNavigation('https://app.test/') as unknown as Navigation),
};

describe.each(Object.keys(makers))('%s navigator subscriber fan-out', (name) => {
  const make = makers[name]!;

  it('a throwing first subscriber does not starve later subscribers', () => {
    const nav = make();
    const seen: string[] = [];
    nav.subscribe(() => {
      throw new Error('boom');
    });
    nav.subscribe(() => seen.push(nav.getLocation().pathname));
    expect(() => nav.navigate('/next')).toThrow('boom'); // not swallowed
    expect(seen).toEqual(['/next']);
    expect(() => nav.navigate('/again')).toThrow('boom');
    expect(seen).toEqual(['/next', '/again']); // every navigation, not just the first
  });

  it('several failures all surface as one AggregateError', () => {
    const nav = make();
    nav.subscribe(() => {
      throw new Error('a');
    });
    nav.subscribe(() => {
      throw new Error('b');
    });
    let caught: unknown;
    try {
      nav.navigate('/x');
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(AggregateError);
    expect((caught as AggregateError).errors.map((e: Error) => e.message)).toEqual(['a', 'b']);
  });

  it('unsubscribing during emit keeps working', () => {
    const nav = make();
    const second = vi.fn();
    let offSecond = () => {};
    nav.subscribe(() => offSecond());
    offSecond = nav.subscribe(second);
    nav.navigate('/one');
    expect(second).not.toHaveBeenCalled();
    const third = vi.fn();
    const off = nav.subscribe(third);
    off();
    nav.navigate('/two');
    expect(third).not.toHaveBeenCalled();
  });
});
