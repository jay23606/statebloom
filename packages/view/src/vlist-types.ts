// The public types of `createVirtualList`, kept apart from `virtual-list.ts` (which re-exports every
// one) so the `vlist-*` implementation modules can use them without an import cycle.
import type { ProjectionDelta } from '@statebloom/boundaries';

/**
 * Inline editor for an enumerated cell (e.g. status/commitment). When a column carries one,
 * its cell becomes keyboard-editable: Left/Right make it the focused row's active cell, and F2 (or
 * Enter on the active cell) swaps the read view for a `<select>` seeded from `value`. A double-click
 * on the cell, or a touch tap on the active cell, does the same.
 * Committing fires `VirtualListOptions.onEditCommit`; the host maps that to a write-path intent.
 */
export interface CellEditor<Row> {
  /** Enumerated options offered by the inline `<select>`. */
  options: ReadonlyArray<{ label: string; value: string }>;
  /** Current value of the field for a row (the select's initial value). */
  value: (row: Row) => string;
}

/** One rendered column: its stable key, optional header text/cell content, and optional inline editor. */
export interface Column<Row> {
  /** Cell content for a row (string | number | lit-html result). */
  cell: (row: Row) => unknown;
  /**
   * Optional inline editor; when present the cell advertises `aria-readonly="false"`, Left/Right
   * can make it the active cell, and F2, Enter, a double-click or a tap on the active cell opens the
   * editor.
   */
  edit?: CellEditor<Row>;
  /**
   * Optional visible column label. Rendered as this column's `role="columnheader"` cell text;
   * omitted columns render an empty header cell (the header row is always present, see
   * `createVirtualList`'s DOM scaffold; this only controls its text content).
   */
  header?: string;
  /** Stable column key (also the gridcell class suffix). */
  key: string;
}

/** A committed inline edit, handed to the host so it can shape a write-path intent. */
export interface EditCommit<Row> {
  columnKey: string;
  rank: number;
  row: Row;
  value: string;
}

/** Configuration accepted by {@link createVirtualList}: the columns to render, the row height/keying
 * strategy, and the callbacks it fires for activation, selection, editing, and windowing. */
export interface VirtualListOptions<Row> {
  /**
   * Formats the live-region string announced on cursor move. Receives the 0-based rank and
   * the full result count; defaults to the English `Row ${rank + 1} of ${count}`. The library never
   * hardcodes locale-specific text beyond that default; a host with i18n (e.g. i18next) supplies its
   * own translated formatter here instead of patching the library.
   */
  announce?: (rank: number, count: number) => string;
  columns: ReadonlyArray<Column<Row>>;
  /** Scroll viewport; the list builds its spacer/layer inside it. */
  container: HTMLElement;
  /**
   * Fired when a row is activated (Enter while the row itself (excluding its editable cells) has
   * focus, or a pointer tap); the host opens its detail. A mouse press activates on `pointerdown`.
   * A touch or pen tap activates on `pointerup`, and only when the contact moved at most 10 CSS px
   * and the list did not scroll: a pan never activates.
   */
  onActivate?: (rank: number, row: Row | null) => void;
  /**
   * Fired when an inline cell edit is committed to a new value (change or Enter). The host maps it
   * to a write-path intent; this primitive never touches a store or worker directly. Not fired when
   * the value is unchanged or on cancel.
   */
  onEditCommit?: (commit: EditCommit<Row>) => void;
  /** Fired when the roving selection moves (arrows, pointer); the host tracks the cursor. */
  onSelect?: (rank: number, row: Row | null) => void;
  /**
   * Fired when the multi-selection changes (toggle/range/select-all/clear, or a delta that moves,
   * removes or reveals a selected row). `ranks` are sorted ascending; `rows` are the matching row
   * data where in the current window (null otherwise). This is the seam a bulk-action overlay
   * consumes.
   *
   * With `rowId`, `ids` is the selection: the ids of every selected row, in rank order
   * where the rank is known, then the rest. `ranks` covers only the selected rows whose position is
   * known (the rank their row holds in the current window, or the rank it was last observed at
   * while no delta since has shown rows shifting or another row at that rank), plus ranks picked
   * before their row was delivered (that rank's first delivered row then joins `ids`). So a
   * selected row out of view stays in `ids` even when `ranks` can no longer place it.
   *
   * After `selectAll()` with `rowId`, every row of the result is selected, including
   * rows that join it later, until the next selection gesture; the user's deselections are the
   * exceptions. The selection is then reported as that flag and never as a list of ids: `all` is
   * `{ except }`, where `except` holds the ids of the rows deselected since the select-all. `ids`
   * does not name the selection: like `ranks`/`rows`, it covers only the selected rows of the
   * current window. A host that acts on the selection resolves "every row of the result except
   * `except`" against its own data, since no list of ids handed over here could cover rows never
   * loaded. The callback fires when that selection changes (select-all, a deselection or
   * reselection, an excepted row leaving the result), and stays silent when the window moves. A rank deselected
   * before its row was delivered has no id yet; it joins `except` once its row is delivered.
   * `all` is undefined outside select-all.
   *
   * `ids` and `all` are omitted (undefined) when `rowId` is not provided: `ranks` is then the
   * whole selection (every rank of the result after `selectAll()`).
   */
  onSelectionChange?: (
    ranks: number[],
    rows: Array<Row | null>,
    ids?: string[],
    all?: { readonly except: readonly string[] }
  ) => void;
  /**
   * Fired when the visible window changes (scroll, cursor move, or a container resize) so a source
   * can refill it. `[start, end)` spans the viewport and may run past the result's last row: the
   * source answers it with the rows that exist, and keeps answering it as the result grows. Not
   * fired again for the range it last reported. Optional: a host may instead `apply()` its whole
   * result once, and the list renders only the viewport's rows of it, re-slicing on scroll and on
   * resize.
   */
  onWindowChange?: (start: number, end: number) => void;
  overscan?: number;
  /**
   * Test seam: derive arbitrary attributes (e.g. `data-task-id` / `data-task-title`) from a row.
   * Each returned entry with a defined value is set on the row host element; entries whose value
   * is undefined (and any key no longer returned when a pooled host is reused for another row)
   * are removed so attributes never leak across rows. Generic across tasks.
   */
  rowAttrs?: (row: Row) => Record<string, string | undefined>;
  rowHeight: number;
  /**
   * Stable row identity (e.g. a task id), opt-in. Governs three
   * identity-aware behaviors, all no-ops when omitted:
   *  1. Re-rank slide: a `patch` that reorders existing rows (same ids, new positions, e.g. an
   *     urgency-driven re-rank) commits at once, then each moved row host slides from its old slot
   *     to its new one with a Web Animations transform (gated on `Element.animate` + `prefers-
   *     reduced-motion`). The hosts stay live and hit-testable throughout, so a click on a row
   *     that is still moving activates that row (a View Transition would take every click until
   *     it ended).
   *  2. Selection identity: the multi-selection is keyed by row id, and the roving
   *     cursor and range anchor are re-keyed to row identity across every position-changing delta,
   *     so a live reorder/insert/delete never silently retargets them. For a selected row outside
   *     the window: it stays selected through any insert, delete or re-rank, and is marked
   *     `aria-selected` again, as itself, when it scrolls back in; it leaves the selection only
   *     when a delta delivers the whole result (a window from rank 0 holding a row at every rank)
   *     without it; its rank is reported only while known (see `onSelectionChange`). A selected
   *     row that leaves the result is dropped and `onSelectionChange` re-fires once; when that
   *     empties the selection, no row is marked `aria-selected` until the next selection gesture.
   *  3. Inline-edit identity: an open editor's rank is re-derived from the row identity it
   *     was opened on, so a live re-rank makes the editor follow its row, keeping any value the user
   *     picked but has not committed yet, rather than silently adopting whatever row now sits
   *     at the old rank; if that row leaves the window the editor closes instead of guessing.
   * Without this option no slide is attempted, and selection/cursor/anchor/editing stay purely
   * rank-based: a delta moves them only where an explicit user gesture already put them (they never
   * track content across a reorder).
   */
  rowId?: (row: Row) => string;
  /**
   * Test seam: derive a `data-testid` attribute value from a row. When provided and the function
   * returns a non-undefined string, the row host element receives `data-testid="<value>"`. When
   * the row is hidden or the function returns undefined, the attribute is removed. Generic across
   * tasks.
   */
  rowTestId?: (row: Row) => string | undefined;
  /**
   * Explicit viewport height for environments where clientHeight is 0 (headless tests). When set,
   * the list uses it as is and does not follow the container's size. When omitted, the list reads
   * the container's `clientHeight` and re-slices when a `ResizeObserver` reports a height change;
   * while that height is 0 (hidden or not laid out), it renders a bounded fallback window of 20
   * rows plus overscan.
   */
  viewportHeight?: number;
}

/** The handle {@link createVirtualList} returns: apply a {@link ProjectionDelta}, drive selection/
 * editing programmatically, and `destroy()` to unmount and restore the caller's container. */
export interface VirtualList<Row> {
  apply(delta: ProjectionDelta<Row>): void;
  /**
   * Begin editing a cell of the focused row: the editable column `columnKey`, else the active cell
   * (the one Left/Right moved to), else the row's first editable column. A no-op when that column
   * is not editable or the row is not rendered.
   */
  beginEdit(columnKey?: string): void;
  /** Cancel the active inline edit without committing; returns focus to the grid. */
  cancelEdit(): void;
  /** Clear the multi-selection set (roving cursor is unaffected). */
  clearSelection(): void;
  destroy(): void;
  /** The cell currently in edit mode, or null. */
  readonly editing: { columnKey: string; rank: number } | null;
  /** Move the roving cursor by `delta` and range-extend the selection from the anchor. */
  extendSelection(delta: number): void;
  moveSelection(delta: number): void;
  /**
   * Select every row of the result: held as a flag plus the rows deselected since, so its
   * cost does not grow with the result. Rows that join the result later are selected too.
   */
  selectAll(): void;
  readonly selectedRank: number;
  /**
   * The multi-selection as ranks, sorted ascending: with `rowId`, the selected rows whose position
   * is known (see `onSelectionChange`). After `selectAll()`, every rank of the result except the
   * deselected rows' known ranks, materialised on each read.
   */
  readonly selectedRanks: number[];
  selectIndex(rank: number): void;
  /** Replace the selection set with the inclusive band between the anchor and `rank`. */
  selectRange(rank: number): void;
  /** Toggle `rank` (default: the cursor) in/out of the selection set; (re)anchors at `rank`. */
  toggleSelection(rank?: number): void;
}
