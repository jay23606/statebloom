// The worker<->main message protocol. ProjectionDelta comes from @statebloom/boundaries (the
// engine-agnostic boundary); these add lifecycle, per-subscription requests, sync, and eviction
// control. Params and rows are type-erased (`unknown`) at the postMessage boundary; the typed seam
// is the client's `source<Params, Row>(name)` and the registry's `get`/`register`.
import type { ProjectId, WorkspaceId } from '@statebloom/core';
import type { ProjectionDelta } from '@statebloom/boundaries';
import type { BootTiming } from './boot.js';
import type { InspectionSnapshot } from './inspect.js';
import type { RowChange } from './sync/sync-source.js';

/**
 * A new intent in postMessage-wire form: branded ids cross as plain strings and are
 * re-branded in the worker (parse-don't-validate). `change` is the partial column overlay the
 * coordinator applies via optimism-as-join.
 */
export interface WireNewIntent {
  auditLabel: string;
  change: Record<string, unknown>;
  entityId: string; // parse-once-exempt: postMessage wire boundary (re-branded in the worker)
  expectedRevision: number;
  id: string;
  ts: number;
}

/**
 * Why an eviction was requested.
 *
 * - `teardown`: the host is releasing this workspace (workspace switch, app dispose). The data is
 *   still the user's; a sibling tab that still has the workspace open must keep it, so the
 *   multi-tab leader skips the destructive DELETE while any other tab is attached.
 * - `revoked`: access to the workspace was confirmed withdrawn. The data must not remain readable
 *   from any tab, so the leader honours it regardless of who else is attached.
 *
 * Optional on the wire and defaulting to `teardown`, so a consumer that omits it (or hand-builds a
 * `StoreRequest`) gets the teardown behaviour.
 */
export type EvictReason = 'teardown' | 'revoked';

/**
 * Optional trace context a request or event carries across the worker boundary: the output of
 * `encodeTraceContext` (`@statebloom/observe`), naming the span the receiver's work belongs to. It is
 * absent when tracing is off, so an untraced message is byte-identical to one from a build without
 * the field, and a receiver that predates it ignores the extra property. A receiver decodes it with
 * `traceParent` (`trace.ts`): an absent or malformed value yields no parent and never throws. It
 * holds two opaque ids and no user data.
 */
export interface TraceCarrier {
  trace?: string;
}

type StoreRequestBody =
  // `workspaceId`: the single workspace this store instance serves for its whole lifetime.
  // The host boots one store per workspace (its `dataDir` is named after the workspace) and tears it
  // down when the active workspace changes, so this is the store's identity, not a query parameter.
  // The write-path coordinator stamps it on every persisted intent and matches it on eviction.
  | { dataDir: string; kind: 'boot'; workspaceId: WorkspaceId }
  | { kind: 'subscribe'; params: unknown; projection: string; subscriptionId: string } // parse-once-exempt: postMessage wire boundary
  | { end: number; kind: 'setWindow'; start: number; subscriptionId: string } // parse-once-exempt: postMessage wire boundary
  | { kind: 'unsubscribe'; subscriptionId: string } // parse-once-exempt: postMessage wire boundary
  // `syncId`: when present, the core acks the request with a `synced` event carrying the
  // same id once the batch is applied (or failed), so the client's `applyChanges` settles on the
  // commit, not on the post. Optional so a sender that needs no ack (a test, a harness) omits it.
  | { changes: ReadonlyArray<RowChange>; kind: 'sync'; syncId?: string; table: string } // parse-once-exempt: postMessage wire boundary
  | { kind: 'evict'; reason?: EvictReason; scope: { workspaceId: WorkspaceId } }
  // Project-granular eviction: unlike `evict`, there is no `teardown` variant and no multi-tab
  // skip. A project revocation must clear every tab's copy of that one project's rows regardless of
  // who else has the workspace open. `multitab/leader.ts`'s `route()` only special-cases
  // `req.kind === 'evict'`, so this kind is unconditionally forwarded by construction.
  | { kind: 'evict-project'; scope: { projectId: ProjectId } }
  // Write path: credentials for the worker-hosted coordinator's submit port (and the user its
  // writes are made for), then the command-to-intent emit and the flush of queued intents to the
  // application's server.
  | {
      apiBaseUrl: string;
      kind: 'setAuth';
      token: string | null;
      userId: string; // parse-once-exempt: postMessage wire boundary
      workspaceId: string; // parse-once-exempt: postMessage wire boundary
    }
  | { kind: 'emit'; spec: WireNewIntent }
  | { kind: 'flush' }
  // Clear a surfaced conflict once the user has decided (overwrite re-emits first, then clears).
  | { intentId: string; kind: 'resolveConflict' } // parse-once-exempt: postMessage wire boundary (re-branded via asIntentId)
  // Durably acknowledge a surfaced plain reject once the UI has shown its notice.
  | { intentId: string; kind: 'acknowledgeReject' } // parse-once-exempt: postMessage wire boundary (re-branded via asIntentId)
  // Dev inspection: pull a redacted snapshot; replay re-emits an intent worker-side.
  | { kind: 'inspect' }
  | { intentId: string; kind: 'replay' } // parse-once-exempt: postMessage wire boundary (re-branded via asIntentId)
  // Graceful teardown: close the PGlite engine and ack `closed` so the main thread can
  // `terminate()` without leaking the handle.
  | { kind: 'dispose' }
  // Liveness probe: the main thread posts `ping` on a fixed cadence and expects a `pong`
  // back. It is answered at the worker's message-loop top (in the multi-tab runtime), not routed
  // through the serialized store-core queue, so a busy-but-alive worker still pongs promptly while
  // a hung or killed worker (blocked event loop) stops ponging and trips the main-thread watchdog.
  // It is a purely local per-tab probe: it never crosses the cross-tab channel.
  | { kind: 'ping' };

/** A request the main thread posts to the worker; see {@link TraceCarrier} for the optional `trace`. */
export type StoreRequest = StoreRequestBody & TraceCarrier;

type StoreEventBody =
  | { kind: 'ready'; timing: BootTiming; warm: boolean }
  | { delta: ProjectionDelta<unknown>; kind: 'delta'; subscriptionId: string } // parse-once-exempt: postMessage wire boundary
  | { kind: 'inspection'; snapshot: InspectionSnapshot }
  // `context` attributes an error to the operation that produced it. Eviction uses it, because a
  // failed eviction leaves revoked rows readable, a security-relevant outcome that an anonymous
  // worker error would bury among ordinary faults. Optional and generic: any handler may attribute
  // itself, and consumers that ignore it are unaffected.
  | { context?: Record<string, unknown>; kind: 'error'; message: string }
  // Ack for a `dispose` request: the engine is closed and resources are released.
  | { kind: 'closed' }
  // Leadership signal for the multi-tab runtime: the main thread gates sync ingress
  // and write-path auth on it (only the leader tab pulls sync / submits).
  | { isLeader: boolean; kind: 'role' }
  // Liveness ack for a `ping`: shows the worker's message loop is still turning. Emitted
  // directly by the multi-tab runtime, never by the store core, so it is not delayed by an
  // in-flight (long-but-legitimate) reprojection pass.
  | { kind: 'pong' }
  // Ack for a `sync` that carried a `syncId`, emitted once the core has finished handling
  // it: the batch is applied to the store, and a query handled after it reads the new rows. `error`
  // is set instead when applying failed (the core still reports the failure as an `error` event
  // too). The multi-tab leader namespaces `syncId` per tab like `subscriptionId` and strips it on
  // the way back; a follower relay acks its in-flight syncs with an `error` when the leader they
  // were forwarded to is replaced, since that leader's ack can no longer arrive.
  | { error?: string; kind: 'synced'; syncId: string }; // parse-once-exempt: postMessage wire boundary

/**
 * An event the worker posts to the main thread. Its optional `trace` names the worker span that
 * produced it (see {@link TraceCarrier}), so the main thread's handling of a reply joins the trace
 * of the request that caused it.
 */
export type StoreEvent = StoreEventBody & TraceCarrier;

/**
 * The generic contract of a store core: the message-handling engine a worker (or the multi-tab
 * leader) drives. The consuming app builds one — wiring its concrete projections, adapters, and
 * schema — via its own `createStoreCore`; the kernel's multi-tab runtime multiplexes it across tabs
 * without knowing any of that. Entity-agnostic: it speaks only the wire protocol.
 */
export interface StoreCore {
  dispose(): Promise<void>;
  handle(req: StoreRequest): Promise<void>;
}
