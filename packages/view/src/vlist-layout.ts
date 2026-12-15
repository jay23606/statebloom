// Pure header-offset/hit-test arithmetic for the virtual list. The sticky header permanently covers
// `headerHeight` of the viewport, so scroll-position-to-rank conversions and hit-testing all need to
// account for it, but the offset is applied asymmetrically at each site (see the per-function
// comments below), which makes the arithmetic easy to get subtly wrong when duplicated inline. This
// module is the single place it lives; the virtual-list call sites only wire scroll/DOM state into
// these functions.

/** Clamp `n` into `[lo, hi]`. The one copy the virtual-list modules share. */
export const clamp = (n: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, n));

/** The `[start, end)` row-index range the current scroll position shows, overscan included, which
 * the list reports as its window. */
export interface VisibleRange {
  readonly end: number;
  readonly start: number;
}

// The sticky header permanently covers `headerHeight` of the viewport, so both the
// scrollTop-to-rank conversion and the visible-row estimate subtract it.
//
// The range is the viewport's, never clamped to the result count. The window is a standing request:
// the host keeps answering it until the list asks again, and the list asks again only on a scroll
// or a cursor move. A request clamped to the count it was made at (`[0, 1)` while the result held
// one row) would keep the host answering `[0, 1)` after the result grew, so the new ranks would
// never be loaded or rendered. A host answers a range past the end with the rows that exist.
export function computeVisibleRange(
  scrollTop: number,
  viewportHeight: number,
  headerHeight: number,
  rowHeight: number,
  overscan: number
): VisibleRange {
  const first = Math.floor(scrollTop / rowHeight);
  // `+ 1`: with scrollTop part-way through row `first`, one more row intersects the viewport than
  // `visible` counts. Derived from `first`, not the raw scrollTop, so the range (and so the host
  // request) only changes when the scroll crosses a row boundary.
  const visible = Math.ceil((viewportHeight - headerHeight) / rowHeight) + 1;
  return { start: Math.max(0, first - overscan), end: first + visible + overscan };
}

/**
 * The row count an unmeasured viewport (`viewportHeight <= 0`: a hidden or not yet laid-out
 * container) is sized as below the header. Bounds the render of a list mounted while hidden, so an
 * in-memory result of any size builds at most this many rows plus overscan until the container
 * gains a height.
 */
export const UNMEASURED_VIEWPORT_ROWS = 20;

/**
 * The ranks the list renders out of the data window it holds, `data`. Every row any part of
 * which shows below the sticky header, plus `overscan` rows each side, fits in `capacity` rows
 * whatever the scroll position. A data window no larger than that is rendered whole (a host that
 * answers `onWindowChange` delivers about that much); a larger one (an in-memory host handing over
 * its whole result) is cut to the `capacity` rows around the viewport.
 *
 * Row `r` spans `[headerHeight + r * rowHeight, …)` in scroll content and the header covers
 * `[scrollTop, scrollTop + headerHeight)`, so the first row on screen is `floor(scrollTop /
 * rowHeight)`. Same first row as `computeVisibleRange`'s start before its overscan is subtracted.
 * Non-positive `viewportHeight` (no layout yet): sized as {@link UNMEASURED_VIEWPORT_ROWS} rows.
 */
export function computeRenderRange(
  data: VisibleRange,
  scrollTop: number,
  viewportHeight: number,
  headerHeight: number,
  rowHeight: number,
  overscan: number
): VisibleRange {
  const visibleRows =
    viewportHeight > 0
      ? Math.max(0, Math.ceil((viewportHeight - headerHeight) / rowHeight))
      : UNMEASURED_VIEWPORT_ROWS;
  const capacity = visibleRows + 1 + overscan * 2;
  if (data.end - data.start <= capacity) return data;
  const first = Math.floor(scrollTop / rowHeight);
  const start = clamp(first - overscan, data.start, data.end - capacity);
  return { start, end: start + capacity };
}

// Returns the `scrollTop` value to scroll to in order to bring `rank` into view, or `null` if it is
// already fully visible. The two cases are mutually exclusive: "scroll up to reveal the top" is
// checked first, and "scroll down to reveal the bottom" only applies when the top is already in
// view.
export function computeScrollAdjustment(
  rank: number,
  scrollTop: number,
  viewportHeight: number,
  headerHeight: number,
  rowHeight: number
): number | null {
  const top = rank * rowHeight;
  // `+ headerHeight`: the row's true bottom edge in scroll-content coordinates sits one
  // header's-worth further down than `top + rowHeight` alone (layer is offset by headerHeight).
  const bottom = top + rowHeight + headerHeight;
  if (top < scrollTop) return top;
  if (bottom > scrollTop + viewportHeight) return bottom - viewportHeight;
  return null; // already visible, no scroll needed
}
