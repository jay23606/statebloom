import { describe, expect, it } from 'vitest';
import { createChannelBus, flushAsync, makeFakeLockManager } from './testing.js';
import { prefixSub, splitSub } from './protocol.js';

describe('multitab test fakes', () => {
  it('delivers a channel message to peers but not the sender', async () => {
    const bus = createChannelBus();
    const a = bus.open();
    const b = bus.open();
    const got: string[] = [];
    a.onmessage = () => got.push('a');
    b.onmessage = () => got.push('b');
    a.postMessage({ type: 'hello', clientId: 'x' });
    await flushAsync();
    expect(got).toEqual(['b']); // only the peer, never the sender
  });

  it('serializes an exclusive lock per name (second waits for first to release)', async () => {
    const locks = makeFakeLockManager();
    let released = false;
    const first = new Promise<void>((hold) => {
      void locks.request('L', { mode: 'exclusive' }, () => {
        return new Promise<void>((release) =>
          setTimeout(() => {
            released = true;
            release();
            hold();
          }, 0)
        );
      });
    });
    let secondRan = false;
    void locks.request('L', { mode: 'exclusive' }, async () => {
      secondRan = released;
    });
    await first;
    await flushAsync();
    expect(secondRan).toBe(true); // ran only after the first released
  });

  it('round-trips a prefixed subscription id', () => {
    const p = prefixSub('client-1', 'sub-3');
    expect(splitSub(p)).toEqual({ clientId: 'client-1', localId: 'sub-3' });
    expect(splitSub('no-separator')).toBeNull();
  });
});
