// The time-travel data seam. The scrubber panel steps through an append-only intent log, but what
// it can show depends on where that log lives, and that boundary is a hard redaction invariant, not
// a convenience:
//
//   • `createLocalStore` runs on the main thread and exposes its real `IntentLog<V>` (with `base`
//     and un-redacted intent `change` values). Over that, `project(logAtStep(log, step), id)`
//     reconstructs an entity's actual value at any step: full-fidelity time-travel.
//
//   • The synced kernel store runs in a worker. The main thread only ever receives the redacted
//     `InspectionSnapshot` (`inspect.ts`): its intents are `InspectedIntent`s carrying id / entityId
//     / auditLabel / status / ts and a redacted `change` (field structure only, never values), and
//     there is no `base`. PII never crosses that boundary. So projection-at-step is impossible over
//     the synced store by construction: you cannot reconstruct a value you were never sent. What the
//     redaction boundary does allow is step-navigation over the intent metadata list plus `replay()`
//     (re-emit), and that is what this arm serves, with no fabricated projection over redacted data.
//
// Both are expressed as one discriminated `IntentLogSource`; the panel renders per `fidelity`. Each
// store type has exactly one adapter below, and both are covered by tests.
import type { EntityId } from '@statebloom/core';
import type { InspectedIntent, IntentLog, LocalStore, StoreHandle } from '@statebloom/local-first';
import { createInspectionStore } from './createInspectionStore.js';
import type { StoreSource } from './store-source.js';

/**
 * Full-fidelity source over a real, main-thread `IntentLog<V>` (a `createLocalStore`, or a fixed
 * seed log). Supports true projection-at-step. `replay` is optional — a pure local log has no
 * worker to re-emit through, so it is omitted there; a source that can re-emit provides it.
 */
export interface FullIntentLogSource<V extends object> {
  readonly fidelity: 'full';
  /** The current log. Truncate with `logAtStep` + reconcile with `project` for value-at-step. */
  getLog(): IntentLog<V>;
  /** Re-emit an intent by id, when the underlying store supports it. */
  replay?(intentId: string): void; // parse-once-exempt: forwards to StoreHandle.replay wire boundary
  /** Fires whenever the log changes (a new intent was appended); returns an unsubscribe. */
  subscribe(onChange: () => void): () => void;
}

/**
 * Redaction-boundary source over the synced worker store. Only the redacted `InspectedIntent`
 * metadata list is available (no `base`, no values), so it serves step-navigation + re-emit.
 * Projection-at-step is unavailable. The panel renders an explicit notice for this arm.
 */
export interface RedactedIntentLogSource {
  readonly fidelity: 'redacted';
  /** The redacted inspected intents in log order (metadata only — no base, no values). */
  getIntents(): ReadonlyArray<InspectedIntent>;
  /** Re-emit an intent through the worker store (the differentiated undo/redo move). */
  replay(intentId: string): void; // parse-once-exempt: forwards to StoreHandle.replay wire boundary
  /** Fires whenever the redacted intent list changes; returns an unsubscribe. */
  subscribe(onChange: () => void): () => void;
}

export type IntentLogSource<V extends object = object> =
  | FullIntentLogSource<V>
  | RedactedIntentLogSource;

/**
 * The entity ids referenced by `log`, in stable first-seen order (base rows first, then any entity
 * that only appears in an intent). The panel projects each of these at the current step. Pure.
 */
export function entityIdsInLog<V extends object>(log: IntentLog<V>): readonly EntityId[] {
  const seen = new Set<EntityId>();
  const ordered: EntityId[] = [];
  for (const id of log.base.keys()) {
    if (!seen.has(id)) {
      seen.add(id);
      ordered.push(id);
    }
  }
  for (const intent of log.intents) {
    if (!seen.has(intent.entityId)) {
      seen.add(intent.entityId);
      ordered.push(intent.entityId);
    }
  }
  return ordered;
}

/**
 * Full-fidelity source over a {@link LocalStore}. `getLog` reads its step history (the live
 * `log` lets go of settled intents, so the history is what the scrubber steps through) and
 * `subscribe` fires on every `update`/`dispatch`, so the scrubber tracks new intents as they land.
 * No `replay`: a local store's intents are all applied on the main thread. Time-travel steps through
 * history without re-emitting intents.
 */
export function localStoreIntentLogSource<V extends object>(
  store: LocalStore<V>
): FullIntentLogSource<V> {
  return {
    fidelity: 'full',
    getLog: () => store.logAt(store.stepCount()),
    subscribe: (onChange) => store.subscribe(() => onChange()),
  };
}

/**
 * Full-fidelity source over a fixed, unchanging `IntentLog<V>` — for a seed/demo log that never
 * grows. `subscribe` is a no-op (nothing ever changes).
 */
export function staticIntentLogSource<V extends object>(log: IntentLog<V>): FullIntentLogSource<V> {
  return {
    fidelity: 'full',
    getLog: () => log,
    subscribe: () => () => {},
  };
}

/**
 * Redaction-boundary source over the synced worker store, read through the consumer's reactive
 * {@link StoreSource}. While it has subscribers it polls `store.inspect()` (via
 * {@link createInspectionStore}) and republishes the redacted intent list; it re-binds when the
 * active store changes and re-emits through whichever store is current. Serves step-nav + re-emit,
 * never projection — the worker sends metadata only.
 */
export function syncedStoreIntentLogSource(source: StoreSource): RedactedIntentLogSource {
  let intents: ReadonlyArray<InspectedIntent> = [];
  const listeners = new Set<() => void>();
  let pollUnsub: (() => void) | null = null;
  let storeUnsub: (() => void) | null = null;

  const notify = (): void => {
    for (const listener of listeners) listener();
  };

  const rebind = (): void => {
    pollUnsub?.();
    pollUnsub = null;
    intents = [];
    const store = source.getStore();
    if (!store) {
      notify();
      return;
    }
    const inspection = createInspectionStore(store);
    pollUnsub = inspection.subscribe(() => {
      intents = inspection.getSnapshot()?.intents ?? [];
      notify();
    });
  };

  return {
    fidelity: 'redacted',
    getIntents: () => intents,
    subscribe(onChange) {
      listeners.add(onChange);
      if (listeners.size === 1) {
        rebind();
        storeUnsub = source.subscribe(rebind);
      }
      return () => {
        listeners.delete(onChange);
        if (listeners.size === 0) {
          pollUnsub?.();
          pollUnsub = null;
          storeUnsub?.();
          storeUnsub = null;
        }
      };
    },
    replay(intentId) {
      source.getStore()?.replay(intentId);
    },
  };
}

/** Convenience: a {@link RedactedIntentLogSource} over one fixed {@link StoreHandle}. */
export function syncedStoreIntentLogSourceFromHandle(
  handle: StoreHandle | null
): RedactedIntentLogSource {
  return syncedStoreIntentLogSource({
    getStore: () => handle,
    subscribe: () => () => {},
  });
}
