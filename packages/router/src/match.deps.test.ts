// `RouteObject` carries no consumer dependency keys: the package names no
// consumer store keys. `RouteObject` defaults `TDepKey` to `string`, and a host binds its own closed
// union — verified here at the type level (`expectTypeOf` is a no-op at runtime; a bad recipe fails
// `tsc`) plus a runtime sanity that `deps` is inert metadata the matcher carries through unchanged.
import { describe, expect, expectTypeOf, it } from 'vitest';
import { matchRoutes, type RouteObject } from './match.js';

// A host's own closed dep-key union — this string set lives with the host, never in the package.
type HostDepKey = 'db' | 'auth' | 'router';

describe('RouteObject<TDepKey> — host-injected dep keys (severed coupling)', () => {
  it('defaults TDepKey to string, so a consumer that does not care stays simple', () => {
    const r: RouteObject = { path: 'x', deps: ['anything', 'goes'] };
    expectTypeOf(r.deps).toEqualTypeOf<readonly string[] | undefined>();
  });

  it("binds a host union: only that host's keys are assignable to deps", () => {
    const r: RouteObject<HostDepKey> = { path: 'x', deps: ['db', 'auth'] };
    expectTypeOf(r.deps).toEqualTypeOf<readonly HostDepKey[] | undefined>();
    // @ts-expect-error 'workspaceStore' is not one of the host's declared dep keys
    const bad: RouteObject<HostDepKey> = { path: 'x', deps: ['workspaceStore'] };
    void bad;
  });

  it('carries deps through matching untouched — the matcher never reads or narrows them', () => {
    const mount = () => () => {};
    const table = [{ path: 'a', mount, deps: ['db'] }] as const satisfies RouteObject<HostDepKey>[];
    const m = matchRoutes(table, '/a');
    expect(m?.at(-1)?.route.deps).toEqual(['db']);
  });
});
