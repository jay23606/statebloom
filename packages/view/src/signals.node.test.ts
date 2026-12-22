// Node only: forces garbage collection through `node:v8`, and switches `NODE_ENV` at run time.
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { computed, effect, getNodeName, signal } from './signals.js';

describe('an unobserved computed is released by its sources', () => {
  setFlagsFromString('--expose-gc');
  const collectGarbage = runInNewContext('gc') as () => void;
  // A real macrotask turn between collections, not fake timers: a WeakRef target stays alive until
  // the job that created or dereferenced it ends, so `deref()` only means something after yielding.
  const settleAndCollect = async (): Promise<void> => {
    for (let i = 0; i < 5; i++) {
      const { promise, resolve } = Promise.withResolvers<void>();
      setTimeout(resolve, 0);
      await promise;
      collectGarbage();
    }
  };

  it('a long-lived signal does not retain a computed nothing observes any more', async () => {
    const store = signal(0);
    const payloads: Array<WeakRef<object>> = [];
    (() => {
      for (let i = 0; i < 100; i++) {
        const payload = { row: i };
        payloads.push(new WeakRef(payload));
        const label = computed(() => `${payload.row}:${store()}`);
        if (i % 2 === 0) {
          effect(() => void label())(); // read by a short-lived effect
        } else {
          label(); // read outside any effect only
        }
      }
    })();
    await settleAndCollect();
    expect(payloads.filter((ref) => ref.deref() !== undefined)).toHaveLength(0);
  });
});

describe('per-node bookkeeping', () => {
  // Production is what the claim is about: a development build also keeps the signal-graph registry
  // (`signal-graph-inspect.ts`), which maps every handle, so this imports the production module.
  it('an unnamed node makes no debug-name entry; a named one keeps its name', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.resetModules();
    const prod = await import('./signals.js');
    const weakMapSet = vi.spyOn(WeakMap.prototype, 'set');
    try {
      const s = prod.signal(0);
      const c = prod.computed(() => s());
      const stop = prod.effect(() => void c());
      const handles = new Set<unknown>([s, c, stop]);
      expect(weakMapSet.mock.calls.filter(([key]) => handles.has(key))).toHaveLength(0);
      stop();
    } finally {
      weakMapSet.mockRestore();
      vi.unstubAllEnvs();
      vi.resetModules();
    }
    const named = signal(0, { name: 'count' });
    const stopNamed = effect(() => void named(), { name: 'logger' });
    expect([
      getNodeName(named),
      getNodeName(computed(() => 1, { name: 'one' })),
      getNodeName(stopNamed),
    ]).toEqual(['count', 'one', 'logger']);
    stopNamed();
  });
});

describe('a signal no reaction reads', () => {
  // Production module: a development build also registers every node with the signal-graph
  // inspector, which keeps sets of its own; it is re-imported after the env stub, hence `import()`.
  it('allocates no observer set when written, read and peeked outside any reaction', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.resetModules();
    const prod = await import('./signals.js');
    const RealSet = globalThis.Set;
    let constructed = 0;
    globalThis.Set = new Proxy(RealSet, {
      construct(target, args, newTarget) {
        constructed++;
        return Reflect.construct(target, args, newTarget) as object;
      },
    });
    let seen: number[];
    try {
      const s = prod.signal(1);
      s.set(2);
      seen = [s(), s.peek(), s.get()];
    } finally {
      globalThis.Set = RealSet;
      vi.unstubAllEnvs();
      vi.resetModules();
    }
    expect({ constructed, seen }).toEqual({ constructed: 0, seen: [2, 2, 2] });
  });
});
