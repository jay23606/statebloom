// The leader returns a `synced` ack to the tab that sent the sync, under that tab's own id, by the
// namespaced syncId, not by whichever tab's request happens to be in flight when the core acks. The
// StoreCore contract does not promise an ack inside the request's own turn (a core may ack a group
// of batches once they commit), so in-flight routing would hand a follower's ack to another tab and
// leave the follower's applyChanges waiting.
import { describe, expect, it } from 'vitest';
import type { StoreCore, StoreEvent, StoreRequest } from '../protocol.js';
import { createLeader } from './leader.js';
import type { ChannelLike, ChannelMessage } from './protocol.js';
import { waitFor } from './testing.js';

describe('createLeader sync acknowledgement routing', () => {
  it('routes each ack to the tab that sent the sync, with its local id, even when acked late', async () => {
    let coreEmit: (event: StoreEvent) => void = () => {};
    const handled: StoreRequest[] = [];
    // A core that records requests and acks nothing on its own: the test acks after both turns.
    const createCore = (emit: (event: StoreEvent) => void): StoreCore => {
      coreEmit = emit;
      return {
        handle: async (req) => {
          handled.push(req);
        },
        dispose: async () => {},
      };
    };
    const posted: ChannelMessage[] = [];
    const channel: ChannelLike = {
      close() {},
      onmessage: null,
      postMessage: (m) => posted.push(m),
    };
    const ownTab: StoreEvent[] = [];
    const leader = createLeader({
      channel,
      clientId: 'tab-a',
      createCore,
      emitToTab: (e) => ownTab.push(e),
    });

    // Two tabs, the same client-local id: tab B's (a follower) first, then the leader's own.
    const req: StoreRequest = { changes: [], kind: 'sync', syncId: 'sync-1', table: 'tasks' };
    leader.onChannelMessage({ clientId: 'tab-b', req, type: 'req' });
    leader.handleTabRequest(req);
    await waitFor(() => handled.length === 2);
    expect(handled.map((r) => r.kind)).toEqual(['sync', 'sync']);

    // Both acks are emitted only now, while the leader's own request is the last one handled.
    for (const req of handled) {
      if (req.kind === 'sync' && req.syncId !== undefined) {
        coreEmit({ kind: 'synced', syncId: req.syncId });
      }
    }

    expect(posted.filter((m) => m.type === 'event')).toEqual([
      { clientId: 'tab-b', event: { kind: 'synced', syncId: 'sync-1' }, type: 'event' },
    ]);
    expect(ownTab).toEqual([{ kind: 'synced', syncId: 'sync-1' }]);
  });
});

describe('createLeader emit acknowledgement', () => {
  it('acks a follower emit only once its core has handled it, and never its own', async () => {
    const { promise: gate, resolve: release } = Promise.withResolvers<void>();
    const handled: StoreRequest[] = [];
    const createCore = (): StoreCore => ({
      handle: async (req) => {
        handled.push(req);
        await gate;
      },
      dispose: async () => {},
    });
    const posted: ChannelMessage[] = [];
    const channel: ChannelLike = {
      close() {},
      onmessage: null,
      postMessage: (m) => posted.push(m),
    };
    const leader = createLeader({ channel, clientId: 'tab-a', createCore, emitToTab: () => {} });
    const emit = (id: string): StoreRequest => ({
      kind: 'emit',
      spec: {
        id,
        entityId: 'note-1',
        change: { title: id },
        expectedRevision: 1,
        auditLabel: 'note.title.update',
        ts: 1,
      },
    });

    leader.onChannelMessage({ clientId: 'tab-b', req: emit('from-b'), type: 'req' });
    leader.handleTabRequest(emit('from-a'));
    await waitFor(() => handled.length === 1);
    expect(posted.filter((m) => m.type === 'emitted')).toEqual([]); // still being handled

    release();
    await waitFor(() => handled.length === 2);
    await waitFor(() => false, 3);
    expect(posted.filter((m) => m.type === 'emitted')).toEqual([
      { clientId: 'tab-b', intentId: 'from-b', type: 'emitted' },
    ]);
  });
});
