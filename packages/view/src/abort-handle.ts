// `createAbortHandle()`: an abortable-fetch primitive for `mount*` route controllers. A REST fetch
// must be cancelled when a rebuild supersedes it (workspace switch, param change, a second call
// before the first resolves) and cancelled again on teardown. The handle is a plain closure-based
// factory (not a class, not a `ReactiveController`: its callers are plain functions returned from
// `mount*`, not controller-attached objects) that tracks exactly one in-flight `AbortController`
// and exposes the two operations those callers need.
/** Tracks exactly one in-flight abortable request; see {@link createAbortHandle}. */
export interface AbortHandle {
  /**
   * Aborts whatever request this handle is currently tracking (no-op if nothing is in flight).
   * Call from a `mount*` function's returned `Dispose` (abort-on-dispose).
   */
  dispose(): void;
  /**
   * Aborts whatever request this handle is currently tracking (no-op if nothing is in flight),
   * then returns a fresh {@link AbortSignal} for the next request. Safe to call repeatedly — each
   * call implicitly cancels the previous one, so the same call covers both "abort the previous
   * fetch before starting a new one" (abort-on-rebuild) and the very first fetch at mount.
   */
  renew(): AbortSignal;
}

/** Creates a handle that tracks exactly one in-flight abortable request at a time. */
export function createAbortHandle(): AbortHandle {
  let controller: AbortController | null = null;
  return {
    renew(): AbortSignal {
      controller?.abort();
      controller = new AbortController();
      return controller.signal;
    },
    dispose(): void {
      controller?.abort();
    },
  };
}
