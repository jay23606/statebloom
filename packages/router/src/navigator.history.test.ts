// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestHistoryNavigator as createHistoryNavigator } from './navigator.test.support.js';

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('createHistoryNavigator', () => {
  it('reads the current window location', () => {
    window.history.replaceState(null, '', '/workspaces/w1?x=1');
    const nav = createHistoryNavigator();
    expect(nav.getLocation().pathname).toBe('/workspaces/w1');
    expect(nav.getLocation().search).toBe('?x=1');
  });

  it('push updates the URL and notifies', () => {
    window.history.replaceState(null, '', '/');
    const nav = createHistoryNavigator();
    const listener = vi.fn();
    nav.subscribe(listener);
    nav.navigate('/b');
    expect(window.location.pathname).toBe('/b');
    expect(nav.getLocation().pathname).toBe('/b');
    expect(listener).toHaveBeenCalled();
  });

  it('reacts to popstate (back/forward) by notifying with the new location', () => {
    window.history.replaceState(null, '', '/');
    const nav = createHistoryNavigator();
    nav.navigate('/b');
    const listener = vi.fn();
    nav.subscribe(listener);
    window.history.replaceState(null, '', '/a');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(listener).toHaveBeenCalled();
    expect(nav.getLocation().pathname).toBe('/a');
  });
});

// A navigator's window listener must be removable.
describe('createHistoryNavigator dispose', () => {
  it('dispose() removes the popstate listener the navigator added', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const nav = createHistoryNavigator();
    const added = add.mock.calls.filter(([type]) => type === 'popstate');
    expect(added).toHaveLength(1);
    const listener = vi.fn();
    nav.subscribe(listener);
    nav.dispose();
    const removed = remove.mock.calls.filter(([type]) => type === 'popstate');
    expect(removed.map(([, handler]) => handler)).toEqual([added[0]![1]]);
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(listener).not.toHaveBeenCalled();
  });
});
