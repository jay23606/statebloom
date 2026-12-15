// In-process fakes for headless multi-tab tests: a BroadcastChannel bus that delivers to peers
// (never the sender, like the real API) and a serializing exclusive LockManager whose `query`
// reports the locks currently held (the leader's liveness probe reads it).
import type { ChannelLike, ChannelMessage, LockManagerLike } from './protocol.js';

export const flushAsync = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

// Drain async work (the leader's internal request queue is fire-and-forget, so tests cannot await
// it directly) until `predicate` holds or `tries` macrotasks elapse.
export async function waitFor(predicate: () => boolean, tries = 100): Promise<void> {
  for (let i = 0; i < tries; i++) {
    if (predicate()) return;
    await flushAsync();
  }
}

export function createChannelBus(): { open(): ChannelLike } {
  const peers = new Set<ChannelLike>();
  return {
    open(): ChannelLike {
      const ch: ChannelLike = {
        onmessage: null,
        postMessage(msg: ChannelMessage) {
          // Deliver on the microtask queue: async like the real API (never synchronous to the
          // sender) but without piling up macrotask timers. A `setTimeout` per message starves the
          // loop once cross-tab traffic and PGlite's own promise chain accumulate.
          for (const peer of peers) {
            if (peer === ch) continue; // BroadcastChannel never echoes to the sender
            queueMicrotask(() => peer.onmessage?.({ data: msg }));
          }
        },
        close() {
          peers.delete(ch);
        },
      };
      peers.add(ch);
      return ch;
    },
  };
}

export function makeFakeLockManager(): LockManagerLike & { granted: string[] } {
  const tail = new Map<string, Promise<unknown>>();
  const granted: string[] = [];
  const held = new Set<string>();
  return {
    granted,
    request(name, _options, callback) {
      const prev = tail.get(name) ?? Promise.resolve();
      const run = prev.then(() => {
        granted.push(name);
        held.add(name);
        return callback();
      });
      const release = (): void => {
        held.delete(name);
      };
      tail.set(name, run.then(release, release));
      return run;
    },
    query: async () => ({ held: [...held].map((name) => ({ name })) }),
  };
}
