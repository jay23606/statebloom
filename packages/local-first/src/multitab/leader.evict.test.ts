// Eviction routing in the leader. A teardown evict is skipped while another tab is attached (a
// closing tab must not wipe a live tab's rows); a revoked evict is always forwarded (access was
// withdrawn, so no sibling tab may keep the data readable). An absent `reason` means teardown. The
// multi-tab runtime is not reachable from the host app, so the routing rule is tested here against a
// recording core.
import { describe, expect, it } from 'vitest';
import { asWorkspaceId } from '@statebloom/core';
import type { StoreCore, StoreRequest } from '../protocol.js';
import { createLeader } from './leader.js';
import { waitFor } from './testing.js';

const WS = asWorkspaceId('22222222-2222-4222-8222-222222222222');

function leaderWithSecondTab() {
  const handled: StoreRequest[] = [];
  const createCore = (): StoreCore => ({
    handle: async (req) => {
      handled.push(req);
    },
    dispose: async () => {},
  });
  const leader = createLeader({
    channel: { close() {}, onmessage: null, postMessage: () => {} },
    clientId: 'tab-a',
    createCore,
    emitToTab: () => {},
    epoch: 1,
  });
  leader.onChannelMessage({ type: 'hello', clientId: 'tab-b' });
  return { handled, leader };
}

describe('createLeader eviction routing', () => {
  it('forwards a revoked evict to the core even with a second tab attached', async () => {
    const { handled, leader } = leaderWithSecondTab();
    leader.handleTabRequest({ kind: 'evict', reason: 'revoked', scope: { workspaceId: WS } });
    await waitFor(() => handled.length === 1);
    expect(handled).toEqual([{ kind: 'evict', reason: 'revoked', scope: { workspaceId: WS } }]);
  });

  it.each([
    ['an explicit teardown', { reason: 'teardown' as const }],
    ['an absent reason', {}],
  ])('skips %s evict while a second tab is attached', async (_name, reason) => {
    const { handled, leader } = leaderWithSecondTab();
    leader.handleTabRequest({ kind: 'evict', ...reason, scope: { workspaceId: WS } });
    // A later request proves the queue drained without the evict reaching the core.
    leader.handleTabRequest({ kind: 'evict', reason: 'revoked', scope: { workspaceId: WS } });
    await waitFor(() => handled.length === 1);
    expect(handled.map((r) => (r.kind === 'evict' ? r.reason : r.kind))).toEqual(['revoked']);
  });

  it('forwards a teardown evict when no other tab is attached', async () => {
    const handled: StoreRequest[] = [];
    const leader = createLeader({
      channel: undefined,
      clientId: 'tab-a',
      createCore: () => ({
        handle: async (req) => {
          handled.push(req);
        },
        dispose: async () => {},
      }),
      emitToTab: () => {},
      epoch: 1,
    });
    leader.handleTabRequest({ kind: 'evict', reason: 'teardown', scope: { workspaceId: WS } });
    await waitFor(() => handled.length === 1);
    expect(handled[0]).toMatchObject({ kind: 'evict', reason: 'teardown' });
  });
});
