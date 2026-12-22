// @vitest-environment node
// Node only: these switch `NODE_ENV` at run time, which a browser bundle has fixed at build time.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetPropagationStats, type Dispose } from './signals.js';

const disposers: Dispose[] = [];
const nextTurn = (): Promise<void> => Promise.resolve();

beforeEach(() => resetPropagationStats());
afterEach(() => {
  for (const dispose of disposers.splice(0)) dispose();
  resetPropagationStats();
});

describe('in a production build', () => {
  it('measures nothing: stats are undefined and subscribers never run', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.resetModules();
    try {
      const prod = await import('./signals.js');
      const source = prod.signal(1);
      const doubled = prod.computed(() => source() * 2);
      const listener = vi.fn();
      const off = prod.subscribePropagationStats(listener);
      disposers.push(prod.effect(() => void doubled()));
      source.set(2);
      await nextTurn();
      off();
      prod.resetPropagationStats();

      expect(prod.getPropagationStats()).toBeUndefined();
      expect(listener).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });
});
