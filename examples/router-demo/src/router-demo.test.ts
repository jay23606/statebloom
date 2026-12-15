import { afterEach, describe, expect, it } from 'vitest';
import { activeMatch, demoRoutes, resolve, runRouterDemo } from './router-demo';
import { setCurrentMatch } from '@statebloom/router';

// Reset the shared active-match singleton between tests so ordering never leaks state.
afterEach(() => setCurrentMatch({}, '/'));

describe('router-demo', () => {
  it('matches the static home route', () => {
    const m = resolve('/');
    expect(m?.at(-1)?.route.path).toBe('/');
  });

  it('matches the :thingId detail route and extracts the param', () => {
    const m = resolve('/things/42');
    expect(m?.at(-1)?.route.path).toBe('/things/:thingId');
    expect(m?.at(-1)?.params).toEqual({ thingId: '42' });
  });

  it('falls through to the catch-all when the id fails the numeric guard', () => {
    const m = resolve('/things/not-a-number');
    expect(m?.at(-1)?.route.path).toBe('*');
  });

  it('publishes the active match into the shared signal', () => {
    resolve('/things/42');
    expect(activeMatch()).toEqual({ params: { thingId: '42' }, pathnameBase: '/things/42' });
  });

  it('drives a navigation session with a working back button', () => {
    const { navigator, visited } = runRouterDemo();
    expect(visited.map((v) => v.matchedPattern)).toEqual([
      '/',
      '/things/:thingId',
      '*', // invalid id → catch-all
      '/things/:thingId', // go(-1) restored the valid detail URL
    ]);
    expect(navigator.getLocation().pathname).toBe('/things/42');
  });

  it('exposes a table whose deps are typed to the demo-owned key union, not a router-owned one', () => {
    // The home route declares a `logger` dep, a key defined in this example, which shows the
    // router package names none of a consumer's dependency keys.
    const home = demoRoutes.find((r) => r.path === '/');
    expect(home?.deps).toEqual(['logger']);
  });
});
