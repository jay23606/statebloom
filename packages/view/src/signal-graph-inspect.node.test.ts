// @vitest-environment node
// Node only: these switch `NODE_ENV` at run time, which a browser bundle has fixed at build time.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type Dispose } from './signals.js';

const disposers: Dispose[] = [];
afterEach(() => {
  for (const dispose of disposers.splice(0)) dispose();
  vi.useRealTimers();
});

describe('in a production build', () => {
  it('keeps no registry: inspectNode, getNamedNodes and subscribeNodeChanges are inert', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.resetModules();
    try {
      const prod = await import('./signals.js');
      const s = prod.signal(1, { name: 'prod-signal' });
      const listener = vi.fn();
      prod.subscribeNodeChanges(listener)();
      s.set(2);
      expect(prod.inspectNode(s)).toBeUndefined();
      expect(prod.getNamedNodes()).toEqual([]);
      expect(listener).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });
});
