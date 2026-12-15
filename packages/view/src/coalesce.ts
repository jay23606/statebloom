// Per-frame delta backpressure. A burst of deltas received within one animation frame is reduced to
// a single delta before it touches the renderer, so the DOM updates at most once per frame
// regardless of sync throughput. Rules:
//   • a `reset` collapses the burst: keep the last reset and fold any deltas after it into its
//     result (full-state backpressure for large changes);
//   • otherwise merge `patch` changes (latest row per position wins) and take the latest `count`;
//   • `window`-only bursts keep the latest window; a window mixed with patch/count folds into a
//     `reset` (a patch cannot carry the window's start move);
//   • an empty/no-op burst yields null (skip the flush entirely).
import type { ProjectionDelta, RowPatch } from '@statebloom/boundaries';
import { applyDeltaToWindow, type WindowState } from './window-state.js';

/** Reduces a burst of same-frame {@link ProjectionDelta}s to one (or `null` if the burst was a no-op). */
export function coalesce<Row>(
  deltas: ReadonlyArray<ProjectionDelta<Row>>
): ProjectionDelta<Row> | null {
  if (deltas.length === 0) return null;
  if (deltas.length === 1) return deltas[0] ?? null;

  let resetIdx = -1;
  for (let i = deltas.length - 1; i >= 0; i--) {
    if (deltas[i]?.type === 'reset') {
      resetIdx = i;
      break;
    }
  }

  if (resetIdx >= 0) {
    const base = deltas[resetIdx] as Extract<ProjectionDelta<Row>, { type: 'reset' }>;
    // Fold every delta after the reset through the same reducer `VirtualList.apply()` uses. A
    // separate copy of this arithmetic can drift from the renderer's (e.g. let a stale tombstone
    // survive a coalesce fold), so there must be only one.
    let state: WindowState<Row> = {
      count: base.result.count,
      rows: [...base.result.rows],
      start: base.result.start,
    };
    for (let i = resetIdx + 1; i < deltas.length; i++) {
      const d = deltas[i];
      if (d) state = applyDeltaToWindow(state, d);
    }
    // `ProjectionResult<Row>.rows` is declared `ReadonlyArray<Row>` because a real reset from a
    // live source never has holes. This synthetic, coalesce-only fold is the one exception (a
    // tombstone folded from a later patch); widening the shared `@statebloom/boundaries` type for
    // that would ripple through every consumer of a real reset. The cast is sound because
    // `applyDeltaToWindow`'s `patch` case writes every tombstone through unfiltered, so every
    // element written above is a genuine `Row` or a deliberate tombstone `null`.
    return {
      type: 'reset',
      result: { rows: state.rows as ReadonlyArray<Row>, start: state.start, count: state.count },
    };
  }

  // Sequential fold: walk the burst in arrival order, applying each delta to one evolving
  // `changes` accumulator (last write wins per position). A `window` fills every position in
  // its range with its rows (a window is a full-range replacement); a `patch` overwrites only
  // the positions it names. Whichever delta arrived last always wins for the positions it
  // touches, matching what the renderer would see if each delta were applied one at a time.
  const changes = new Map<number, Row | null>();
  let latestCount: number | null = null;
  let lastWindow: Extract<ProjectionDelta<Row>, { type: 'window' }> | null = null;
  let sawWindow = false;
  let sawRowOrCount = false;
  for (const d of deltas) {
    if (d.type === 'window') {
      sawWindow = true;
      lastWindow = d;
      d.rows.forEach((row, i) => changes.set(d.start + i, row));
    } else if (d.type === 'patch') {
      sawRowOrCount = true;
      latestCount = d.count;
      for (const change of d.changes) changes.set(change.pos, change.row);
    } else if (d.type === 'count') {
      sawRowOrCount = true;
      latestCount = d.count;
    }
  }

  if (sawWindow && !sawRowOrCount) return lastWindow;
  // A `window` delta moves the window start: `applyDeltaToWindow`'s `window` case replaces both
  // `rows` and `start`. A `patch` cannot move `start`: its case keeps `state.start` and drops every
  // out-of-window position. Flattening a `window`-plus-`patch`/`count` burst into a single `patch`
  // (the code below) would therefore discard the window's start move: the emitted patch's positions
  // would land out-of-window against the renderer's old start and be dropped, leaving the list
  // rendering the stale window. When a window is present alongside patch/count, this mirrors the
  // reset branch above: fold from the last window's state through the shared `applyDeltaToWindow`
  // reducer and emit a `reset`, the only delta shape that can carry a start move.
  //
  // This is equivalent to applying the deltas one at a time: `VirtualList.apply()` folds every
  // delta type, `reset` included, through the same reducer, so the coalesced reset lands on the
  // same window state as window+patch applied separately. `apply()`'s selection remap treats a
  // `reset` as "may just be a large scroll, keep selection", which is right for a window move (a
  // window move is a scroll, not a row removal), and its re-rank slide fires only for `patch`, so a
  // window move does not animate.
  if (sawWindow) {
    let lastWindowIdx = -1;
    for (let i = deltas.length - 1; i >= 0; i--) {
      if (deltas[i]?.type === 'window') {
        lastWindowIdx = i;
        break;
      }
    }
    const win = deltas[lastWindowIdx] as Extract<ProjectionDelta<Row>, { type: 'window' }>;
    // Nothing after the last window is itself a window, so only patch/count follow it. `latestCount`
    // is non-null here (this path requires `sawRowOrCount`); the `?? 0` only satisfies the type. The
    // seed count covers the case where the only count/patch preceded the window and the window's
    // case preserved it.
    let state: WindowState<Row> = {
      count: latestCount ?? 0,
      rows: [...win.rows],
      start: win.start,
    };
    for (let i = lastWindowIdx + 1; i < deltas.length; i++) {
      const d = deltas[i];
      if (d) state = applyDeltaToWindow(state, d);
    }
    // Same tombstone-widening cast as the reset branch above: folded rows may hold deliberate
    // `null` tombstones from patches, which `applyDeltaToWindow`'s `patch` case writes through
    // unfiltered and the renderer already handles, so widening the shared
    // `ProjectionResult<Row>.rows` type here is sound.
    return {
      type: 'reset',
      result: { rows: state.rows as ReadonlyArray<Row>, start: state.start, count: state.count },
    };
  }
  if (changes.size > 0) {
    const sorted: RowPatch<Row>[] = [...changes.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([pos, row]) => ({ pos, row }));
    return { type: 'patch', changes: sorted, count: latestCount ?? 0 };
  }
  if (latestCount !== null) return { type: 'count', count: latestCount };
  return null;
}
