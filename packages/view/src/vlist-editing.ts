// Inline cell editing for `createVirtualList`. The editor itself renders in vlist-rows.ts; this
// module owns opening, closing, committing, and re-keying an open edit across deltas.
import { buildRankIdMaps, remapEditingIdentity } from './vlist-identity.js';
import { activeDescendantId, isRendered, type VListState } from './vlist-state.js';
import type { Column } from './vlist-types.js';

/**
 * Begin editing a cell of the focused row; the row effect focuses the editor. The cell is the
 * editable column `columnKey` names, else the active cell, else the row's first editable column.
 * A `columnKey` that names no editable column, and a row that is not rendered (outside the window,
 * or past the viewport's slice of it, so there is no host to edit in), make this a no-op.
 */
export function beginEdit<Row>(s: VListState<Row>, columnKey?: string): void {
  if (s.count === 0 || s.editing.peek()) return;
  const rank = s.selected.peek();
  const key = columnKey ?? s.activeColumn.peek();
  const col =
    key === null ? s.columns.find((c) => c.edit) : s.columns.find((c) => c.key === key && c.edit);
  if (!col || !isRendered(s, rank)) return;
  s.editing.set({ columnKey: col.key, rank });
}

/**
 * Make the editable column `columnKey` the cursor row's active cell, or give focus back to the row
 * with null. A key that names no editable column is ignored. `aria-activedescendant` follows.
 */
export function setActiveColumn<Row>(s: VListState<Row>, columnKey: string | null): void {
  if (columnKey !== null && !s.columns.some((c) => c.key === columnKey && c.edit)) return;
  s.activeColumn.set(columnKey);
  if (s.count > 0) {
    s.container.setAttribute('aria-activedescendant', activeDescendantId(s, s.selected.peek()));
  }
}

/**
 * Left (`step` -1) or Right (+1): move the active cell to the previous or next editable column of
 * the cursor row; Left from the first editable column gives focus back to the row, and Right from
 * the last stays put. Returns false when the list has no editable column, so the key keeps its
 * default action.
 */
export function moveActiveColumn<Row>(s: VListState<Row>, step: -1 | 1): boolean {
  const editable = s.columns.filter((c) => c.edit);
  if (editable.length === 0) return false;
  const current = s.activeColumn.peek();
  const at = current === null ? -1 : editable.findIndex((c) => c.key === current);
  const next = Math.min(Math.max(at + step, -1), editable.length - 1);
  if (next !== at) setActiveColumn(s, editable[next]?.key ?? null);
  return true;
}

/**
 * Close the editor. With `refocus` (the default) focus returns to the grid so roving navigation
 * resumes; the editor's blur passes false when focus is already moving to another element (Tab, or
 * a click on another control), which must keep it.
 */
export function endEdit<Row>(s: VListState<Row>, refocus = true): void {
  if (s.editing.peek() === null) return;
  s.editDraft = null;
  s.editing.set(null);
  if (refocus) s.container.focus();
}

export function cancelEdit<Row>(s: VListState<Row>): void {
  endEdit(s);
}

/**
 * Commit `value` for an edited cell; emits onEditCommit only when the value actually changed.
 * `refocus` is passed to {@link endEdit}.
 */
export function commitEdit<Row>(
  s: VListState<Row>,
  rank: number,
  row: Row,
  col: Column<Row>,
  value: string,
  refocus = true
): void {
  const changed = col.edit ? col.edit.value(row) !== value : false;
  endEdit(s, refocus);
  if (changed) s.options.onEditCommit?.({ columnKey: col.key, rank, row, value });
}

/**
 * Re-key the open inline editor to row identity across a position-changing delta, as
 * `remapCursorByIdentity` does for the cursor. The editor's rank is resolved back to the id it named
 * before the delta and forward to that id's new rank, so an edit in progress follows its row
 * instead of silently re-seeding from whatever row now occupies the old rank. When the edited row
 * is no longer in the window (moved off-screen or removed) the editor closes rather than guessing
 * at a replacement. No-op without `rowId`: editing then has no identity to track and stays purely
 * rank-based.
 */
export function remapEditingByIdentity<Row>(
  s: VListState<Row>,
  prevRows: ReadonlyArray<Row | null>,
  prevStart: number
): void {
  const rowId = s.options.rowId;
  const edit = s.editing.peek();
  if (!rowId || !edit) return;
  const { idByRank: prevIdByRank } = buildRankIdMaps(prevRows, prevStart, rowId);
  const { rankById: nextRankById } = buildRankIdMaps(s.rows, s.windowStart, rowId);
  const result = remapEditingIdentity(edit, prevIdByRank, nextRankById);
  if (result.action === 'close') endEdit(s); // the row left the window/result set: don't guess
  else if (result.action === 'move') {
    // The editor is re-created on the row's new host; carry the user's uncommitted choice
    // over from the live control (still the only editor in the DOM) instead of re-seeding it.
    const live = s.layer.querySelector<HTMLSelectElement>('select.cell-editor');
    if (live) s.editDraft = live.value;
    s.editing.set({ columnKey: edit.columnKey, rank: result.rank });
  }
}
