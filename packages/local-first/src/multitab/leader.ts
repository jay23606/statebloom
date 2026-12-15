// The leader runtime: owns the single StoreCore and multiplexes it across every tab. Subscriptions
// and sync acks are namespaced by clientId so one core serves all tabs; deltas and `synced` acks
// route by that prefix, other events to the client whose request is in flight. The main-thread
// client and createStoreCore need no multi-tab awareness: subscriptionId and syncId are opaque
// strings to them.
//
// Client liveness: a tab that dies never posts `gone`. Every LIVENESS_PROBE_MS (30 s) while any
// client that advertised a liveness lock in its `hello` is attached, the leader runs `locks.query()`
// and drops each such client whose lock is no longer held: its subscriptions are unsubscribed in the
// core and it leaves `clients`, so a later teardown `evict` is honoured. A dead client is therefore
// dropped at most 30 s (one probe, plus the query's own latency) after the browser frees its lock. A
// live tab, frozen or backgrounded included, keeps its lock and is never dropped however long it
// stays silent; a client that advertised no lock (an older build) is never probed. The rule and the
// lock are described in `protocol.ts`.
import type { StoreEvent, StoreRequest } from '../protocol.js';
import type { StoreCore } from '../protocol.js';
import type { ChannelLike, ChannelMessage, LockManagerLike } from './protocol.js';
import { prefixSub, splitSub } from './protocol.js';

/** How often the leader probes advertised client locks; also the drop bound for a dead tab. */
export const LIVENESS_PROBE_MS = 30_000;

export interface LeaderDeps {
  channel: ChannelLike | undefined;
  clientId: string; // parse-once-exempt: transport id (uuid for cross-tab routing), not a domain entity
  createCore: (emit: (event: StoreEvent) => void) => StoreCore;
  emitToTab: (event: StoreEvent) => void;
  epoch?: number;
  /** Probes followers' liveness locks; without it no client is ever probed. */
  locks?: LockManagerLike | undefined;
}

export interface Leader {
  dispose(): Promise<void>;
  handleTabRequest(req: StoreRequest): void;
  onChannelMessage(msg: ChannelMessage): void;
}

export function createLeader(deps: LeaderDeps): Leader {
  const { clientId: ownId, channel, emitToTab, createCore, locks } = deps;
  const epoch = deps.epoch ?? Date.now();
  const clients = new Set<string>([ownId]);
  const subsByClient = new Map<string, Set<string>>(); // clientId to set of local subscriptionIds
  const livenessLocks = new Map<string, string>(); // clientId to the lock its hello advertised
  let probeTimer: ReturnType<typeof setInterval> | undefined;

  let activeClientId = ownId;
  const sendToClient = (target: string, event: StoreEvent): void => {
    if (target === ownId) emitToTab(event);
    else channel?.postMessage({ type: 'event', clientId: target, event });
  };

  const core = createCore((event) => {
    if (event.kind === 'delta') {
      const split = splitSub(event.subscriptionId);
      if (split) sendToClient(split.clientId, { ...event, subscriptionId: split.localId });
      else sendToClient(ownId, event);
    } else if (event.kind === 'synced') {
      // By the id, not by the in-flight client: a core may ack after a later request has started.
      const split = splitSub(event.syncId);
      if (split) sendToClient(split.clientId, { ...event, syncId: split.localId });
      else sendToClient(ownId, event);
    } else {
      sendToClient(activeClientId, event); // ready / error / inspection / closed / role
    }
  });

  let q: Promise<void> = Promise.resolve();
  const enqueue = (from: string, req: StoreRequest): void => {
    q = q.then(async () => {
      activeClientId = from;
      await core.handle(req);
      // A follower holds its emit until a core has handled it, to replay it to the next leader if
      // this one goes away first; this tells it to let go.
      if (req.kind === 'emit' && from !== ownId) {
        channel?.postMessage({ type: 'emitted', clientId: from, intentId: req.spec.id });
      }
    });
  };

  const dropClient = (from: string): void => {
    clients.delete(from);
    livenessLocks.delete(from);
    if (livenessLocks.size === 0 && probeTimer !== undefined) {
      clearInterval(probeTimer);
      probeTimer = undefined;
    }
    const subs = subsByClient.get(from);
    if (subs) {
      for (const localId of subs)
        enqueue(from, { kind: 'unsubscribe', subscriptionId: prefixSub(from, localId) });
      subsByClient.delete(from);
    }
  };

  // Drop every probed client whose lock the browser has freed. The candidates are fixed
  // before the query and each is re-checked after it, so a client that re-advertised meanwhile is
  // judged on the next probe rather than this one.
  const probe = async (lockManager: LockManagerLike): Promise<void> => {
    const probed = [...livenessLocks];
    const { held = [] } = await lockManager.query();
    const live = new Set(held.map((lock) => lock.name));
    for (const [id, name] of probed) {
      if (!live.has(name) && livenessLocks.get(id) === name) dropClient(id);
    }
  };

  const watch = (id: string, livenessLock: string | undefined): void => {
    if (!locks || livenessLock === undefined || id === ownId) return;
    livenessLocks.set(id, livenessLock);
    probeTimer ??= setInterval(() => void probe(locks), LIVENESS_PROBE_MS);
  };

  const announce = (): void => channel?.postMessage({ type: 'leader-announce', epoch });

  function route(from: string, req: StoreRequest): void {
    if (req.kind === 'boot' || req.kind === 'dispose') return; // leader owns engine lifecycle
    if (req.kind === 'setAuth' && from !== ownId) return; // followers' auth dropped
    // A `revoked` eviction is honoured unconditionally: access has been withdrawn, so the data must
    // not stay readable from a sibling tab that is still attached. Any other eviction is a teardown
    // (an absent `reason` means `teardown`), and is honoured only when no other tab still needs the
    // workspace data; otherwise it is skipped, because a closing follower must not wipe a live tab's
    // rows. The caller keeps its subscriptions either way; a tab actually leaving cleans up via
    // `client-gone`, not evict.
    if (req.kind === 'evict' && req.reason !== 'revoked') {
      const othersConnected = [...clients].some((c) => c !== from);
      if (othersConnected) return;
    }
    if (req.kind === 'subscribe') {
      let s = subsByClient.get(from);
      if (!s) subsByClient.set(from, (s = new Set()));
      s.add(req.subscriptionId);
    } else if (req.kind === 'unsubscribe') {
      subsByClient.get(from)?.delete(req.subscriptionId);
    }
    // Namespace the subscription id by client so two tabs' `sub-1`s never collide, and a sync's
    // `syncId` the same way so its ack finds its way back. The cast avoids the excess-property
    // check on the spread (only sub-bearing members reach that branch).
    let prefixed: StoreRequest = req;
    if ('subscriptionId' in req) {
      prefixed = { ...req, subscriptionId: prefixSub(from, req.subscriptionId) } as StoreRequest;
    } else if (req.kind === 'sync' && req.syncId !== undefined) {
      prefixed = { ...req, syncId: prefixSub(from, req.syncId) };
    }
    enqueue(from, prefixed);
  }

  announce();

  return {
    handleTabRequest(req) {
      if (req.kind === 'boot') {
        enqueue(ownId, req); // the leader's own tab boot drives the real engine boot, then `ready`
        announce();
        return;
      }
      route(ownId, req);
    },
    onChannelMessage(msg) {
      if (msg.type === 'hello') {
        clients.add(msg.clientId);
        watch(msg.clientId, msg.livenessLock);
        announce(); // let a late joiner resolve its boot
      } else if (msg.type === 'gone') {
        dropClient(msg.clientId);
      } else if (msg.type === 'req') {
        clients.add(msg.clientId);
        route(msg.clientId, msg.req);
      }
    },
    async dispose() {
      clearInterval(probeTimer);
      probeTimer = undefined;
      await q;
      activeClientId = ownId;
      await core.handle({ kind: 'dispose' });
    },
  };
}
