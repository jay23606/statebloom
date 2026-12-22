// @vitest-environment node
// Node only: forces garbage collection through `node:v8` and `node:vm`.
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createNodeRegistry } from './signal-graph-inspect.js';

setFlagsFromString('--expose-gc');
const gc = runInNewContext('gc') as () => void;

describe('node registry memory', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('releases the refs of collected named nodes without named() being called', async () => {
    const RealWeakRef = WeakRef;
    // Watches each ref the registry creates, to see whether the registry still holds it.
    const refs: WeakRef<object>[] = [];
    vi.stubGlobal(
      'WeakRef',
      class extends RealWeakRef<object> {
        constructor(target: object) {
          super(target);
          refs.push(new RealWeakRef(this));
        }
      }
    );
    const registry = createNodeRegistry();
    const live = { name: 'kept' };
    registry.trackEffect({}, live);
    for (let i = 0; i < 1000; i++) registry.trackEffect({}, { name: `dropped-${i}` });

    await vi.waitFor(() => {
      gc();
      expect(refs.filter((ref) => ref.deref() !== undefined)).toHaveLength(1);
    });
    expect(registry.named().map((node) => node.name)).toEqual(['kept']);
  });
});
