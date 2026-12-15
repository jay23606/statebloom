// The liveness ping is answered at the top of the worker message loop, before election,
// leader/follower routing, or boot, and without touching the store core. These tests check that
// the pong is emitted even pre-boot (no `createCore` call) and stays local to the tab.
import { describe, expect, it, vi } from 'vitest';
import { createMultiTabRuntime } from './runtime.js';
import type { StoreCore, StoreEvent } from '../protocol.js';

function stubCore(): StoreCore {
  return {
    handle: vi.fn(async () => {}),
    dispose: vi.fn(async () => {}),
  };
}

describe('createMultiTabRuntime liveness ping', () => {
  it('answers a ping with a pong via emitToTab, without booting the core', () => {
    const events: StoreEvent[] = [];
    const createCore = vi.fn(() => stubCore());
    const rt = createMultiTabRuntime({
      emitToTab: (e) => events.push(e),
      createCore,
    });

    rt.handleTabRequest({ kind: 'ping' });

    expect(events).toEqual([{ kind: 'pong' }]);
    // The probe must not spin up the engine/core just to answer a liveness check.
    expect(createCore).not.toHaveBeenCalled();
  });

  it('answers repeated pings each with a pong', () => {
    const events: StoreEvent[] = [];
    const rt = createMultiTabRuntime({
      emitToTab: (e) => events.push(e),
      createCore: () => stubCore(),
    });

    rt.handleTabRequest({ kind: 'ping' });
    rt.handleTabRequest({ kind: 'ping' });
    rt.handleTabRequest({ kind: 'ping' });

    expect(events).toEqual([{ kind: 'pong' }, { kind: 'pong' }, { kind: 'pong' }]);
  });
});
