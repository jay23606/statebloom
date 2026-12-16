// Orchestrates one tab's worker: runs leader election, acts as a follower while waiting, and
// promotes (leader/follower switch) when it acquires the lock. The cross-tab channel name needs the
// dataDir, which only arrives with `boot`; so when given an `openChannel` factory the runtime starts
// lazily on the first boot. Unit tests inject a ready `channel` + `dataDir` (eager path).
import type { StoreEvent, StoreRequest } from '../protocol.js';
import type { StoreCore } from '../protocol.js';
import type { ChannelLike, LockManagerLike } from './protocol.js';
import { channelMessageSchema, channelName, clientLockName } from './protocol.js';
import { electLeader, type Election } from './election.js';
import { createLeader, type Leader } from './leader.js';
import { createFollower, type Follower } from './follower.js';

export interface RuntimeDeps {
  /** Eager: a ready channel (unit tests). */
  channel?: ChannelLike;
  clientId?: string;
  createCore: (emit: (event: StoreEvent) => void) => StoreCore;
  /** Known up front in the eager (test/single-tab) path; resolved from `boot` in the lazy path. */
  dataDir?: string;
  emitToTab: (event: StoreEvent) => void;
  locks?: LockManagerLike;
  /** Lazy: open the channel once the dataDir is known (real worker). */
  openChannel?: (name: string) => ChannelLike;
}

export interface MultiTabRuntime {
  dispose(): Promise<void>;
  handleTabRequest(req: StoreRequest): void;
}

export function createMultiTabRuntime(deps: RuntimeDeps): MultiTabRuntime {
  const clientId = deps.clientId ?? crypto.randomUUID();
  const { emitToTab, createCore } = deps;

  let leader: Leader | null = null;
  let follower: Follower | null = null;
  let election: Election | null = null;
  let activeChannel: ChannelLike | undefined;
  // The `boot` this tab issued, kept whole rather than just its `dataDir`: promoting a follower to
  // leader has to drive a real boot into the fresh core, and that boot must carry the same workspace
  // the tab booted for, because the coordinator scopes its rehydrate and its eviction to it.
  // Reconstructing the request from the resolved dataDir alone would have to invent one.
  let bootRequest: Extract<StoreRequest, { kind: 'boot' }> | null = null;
  const buffer: StoreRequest[] = [];
  let started = false;
  let disposed = false;

  const becomeLeader = (): void => {
    if (disposed) return; // the lock can be granted to a tab that already tore down; ignore it
    const prior = follower;
    follower = null;
    const { locks } = deps;
    leader = createLeader({ clientId, channel: activeChannel, emitToTab, createCore, locks });
    emitToTab({ kind: 'role', isLeader: true });
    for (const req of buffer.splice(0)) leader.handleTabRequest(req);
    if (prior) {
      // This tab acted as a follower first (its boot was captured, not forwarded). Syncs it
      // forwarded to the old leader and has not seen acked never will be: fail them. Then drive a
      // real (warm) boot into the fresh core, re-issue our own active subscriptions, and hand it the
      // emits the old leader never acked, so a save made during the handoff is not lost.
      prior.releaseLiveness(); // a leader is never probed: it holds the election lock instead
      prior.failInFlightSyncs();
      if (prior.needsBoot() && bootRequest) leader.handleTabRequest(bootRequest);
      for (const req of prior.activeSubscriptions()) leader.handleTabRequest(req);
      for (const req of prior.unackedEmits()) leader.handleTabRequest(req);
    }
  };

  const start = (dataDir: string, channel: ChannelLike | undefined): void => {
    if (started) return;
    started = true;
    activeChannel = channel;
    election = electLeader(dataDir, deps.locks, becomeLeader);
    if (!leader && channel) {
      // Election did not resolve synchronously: relay as a follower until we (maybe) acquire it.
      const liveness = deps.locks && {
        lockName: clientLockName(dataDir, clientId),
        locks: deps.locks,
      };
      follower = createFollower({ clientId, channel, emitToTab, liveness });
      emitToTab({ kind: 'role', isLeader: false });
      for (const req of buffer.splice(0)) follower.handleTabRequest(req);
    }
    if (channel) {
      channel.onmessage = (e) => {
        // Any script on the origin that knows the channel name can post here, so a message is
        // parsed before the leader or follower sees it, and one that does not match is dropped.
        const parsed = channelMessageSchema.safeParse(e.data);
        if (!parsed.success) {
          console.warn('[multitab] dropped a malformed channel message:', parsed.error);
          return;
        }
        if (leader) leader.onChannelMessage(parsed.data);
        else follower?.onChannelMessage(parsed.data);
      };
    }
  };

  // Eager path: a channel is injected up front (unit tests). Otherwise we start lazily on the first
  // `boot`, because the lock + channel names need the dataDir, which only arrives with that request.
  if (deps.channel) start(deps.dataDir ?? 'memory://', deps.channel);

  return {
    handleTabRequest(req) {
      // Liveness probe: answer at the very top of the message loop, before
      // election/leader/follower routing and independent of boot state. A pong here shows only that
      // this worker's event loop is still turning, which is the signal the main-thread watchdog
      // needs to tell a hung or crashed worker apart from a merely busy one. Purely local: never
      // crosses `activeChannel`.
      if (req.kind === 'ping') {
        emitToTab({ kind: 'pong' });
        return;
      }
      if (req.kind === 'boot') {
        // Recorded before `start`, which can synchronously win the lock and promote this tab.
        bootRequest = req;
        if (!started) start(req.dataDir, deps.openChannel?.(channelName(req.dataDir)));
      }
      if (leader) leader.handleTabRequest(req);
      else if (follower) follower.handleTabRequest(req);
      else buffer.push(req); // pre-decision (no channel, lock still pending)
    },
    async dispose() {
      disposed = true;
      if (leader) await leader.dispose();
      else follower?.dispose();
      election?.release(); // free the lock so a waiting follower promotes
      activeChannel?.close();
    },
  };
}
