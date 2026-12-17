// Keyboard and pointer input for `createVirtualList`. `virtual-list.ts` attaches these handlers to
// the container and removes them on destroy.
import { measureBudget } from './latency-budget.js';
import { beginEdit, moveActiveColumn } from './vlist-editing.js';
import { isSelectionEmpty } from './vlist-identity.js';
import {
  clearSelection,
  extendSelection,
  moveFocus,
  selectAll,
  selectIndex,
  selectRange,
  toggleSelection,
} from './vlist-selection.js';
import { rowAt, viewportHeight, type VListState } from './vlist-state.js';

/** Editable controls a cell may render (`Column.cell` returns any lit-html result), plus the
 * grid's own inline `<select>` editor. */
const ROW_FIELD = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';
/** Everything whose keys (Space, Enter, arrows, Ctrl+A) belong to the control, not the grid. */
const ROW_CONTROL = `${ROW_FIELD}, button, a[href]`;

/**
 * True when `e` comes from a control inside a row host. The container-level handlers would
 * otherwise treat it as a grid gesture: Space would toggle the row instead of typing a space, and a
 * click on the open editor would open the row's detail.
 */
function fromRowControl(e: Event, selector: string): boolean {
  const target = e.target as Element | null;
  if (target === null || target.nodeType !== Node.ELEMENT_NODE) return false;
  const host = target.closest('[data-rowindex]');
  const control = target.closest(selector);
  return host !== null && control !== null && host.contains(control);
}

export function handleKeydown<Row>(s: VListState<Row>, e: KeyboardEvent): void {
  if (fromRowControl(e, ROW_CONTROL)) return;
  // Keys on a header control (the sort button, or anything a consumer puts in `Column.header`)
  // stay with it; they are not row gestures.
  if ((e.target as Element | null)?.closest?.('[role="columnheader"]')) return;
  // While a cell editor is open it owns all keys (commit/cancel live on the <select>); the grid
  // stays inert so arrows/Space don't rove or select underneath the editor.
  if (s.editing.peek() !== null) return;
  // Budget: performance_budget.md's "Keypress / typing feedback" row (≤16/33/50ms) rather than
  // "Reorder / drag interaction" — this handler moves the roving cursor/selection from the
  // keyboard, not a pointer-drag reorder. Both rows share the same numbers, so the choice only
  // affects the telemetry label. Wraps the selection-move + synchronous re-render
  // (selectIndex/extendSelection/etc. call `emitWindow`/`renderWindow` inline) so the budget
  // covers the whole keypress-to-paint window, not just the dispatch.
  measureBudget('grid-keypress-to-paint', 16, () => {
    const modifier = e.ctrlKey || e.metaKey;
    // F2 begins editing the active cell, or the focused row's first editable cell (the
    // conventional spreadsheet edit key).
    if (e.key === 'F2') {
      e.preventDefault();
      beginEdit(s);
      return;
    }
    // Enter edits the active cell; on the row itself it activates (opens the row). Space toggles
    // the focused row's selection: opening a row and (de)selecting it are distinct gestures.
    if (e.key === 'Enter') {
      e.preventDefault();
      if (s.activeColumn.peek() !== null) {
        beginEdit(s);
        return;
      }
      const rank = s.selected.peek();
      s.options.onActivate?.(rank, rowAt(s, rank));
      return;
    }
    if (e.key === ' ') {
      e.preventDefault();
      // Shift+Space selects the band from the anchor to the cursor (after Ctrl+Arrow moved the
      // cursor away from it); Space and Ctrl/Cmd+Space toggle the cursor row.
      if (e.shiftKey && !modifier) selectRange(s, s.selected.peek());
      else toggleSelection(s);
      return;
    }
    // Left/Right move the active cell among the focused row's editable columns. With no editable
    // column they mean nothing here and keep their default action (scrolling the container).
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      if (moveActiveColumn(s, e.key === 'ArrowLeft' ? -1 : 1)) e.preventDefault();
      return;
    }
    if (modifier && (e.key === 'a' || e.key === 'A')) {
      e.preventDefault();
      selectAll(s);
      return;
    }
    if (e.key === 'Escape') {
      if (isSelectionEmpty(s.selection.peek())) return;
      e.preventDefault();
      clearSelection(s);
      return;
    }
    const page = Math.max(1, Math.ceil(viewportHeight(s) / s.rowHeight));
    const moves: Record<string, number> = {
      ArrowDown: 1,
      ArrowUp: -1,
      PageDown: page,
      PageUp: -page,
      Home: -s.count,
      End: s.count,
    };
    const delta = moves[e.key];
    if (delta === undefined) return;
    e.preventDefault();
    // Ctrl/Cmd+Arrow moves the cursor and leaves the selection alone, so Space can then add a row
    // that is not next to the others.
    if (modifier && !e.shiftKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      moveFocus(s, s.selected.peek() + delta);
      return;
    }
    // Shift with any move key (arrows, Page Up/Down, Home/End) range-extends the selection from the
    // anchor; a bare move key collapses it.
    if (e.shiftKey) {
      extendSelection(s, delta);
      return;
    }
    selectIndex(s, s.selected.peek() + delta);
  });
}

/** How far (CSS px) a touch or pen contact may travel and still count as a tap rather than a pan. */
const TAP_SLOP_PX = 10;

/** Pointer input for one list: the container's `pointerdown` handler and the gesture it may own. */
export interface PointerInput {
  /** Drops a pending touch or pen tap and its gesture listeners without activating anything. */
  cancel(): void;
  readonly handlePointerDown: (e: PointerEvent) => void;
}

/** A touch or pen contact on a row, waiting for its `pointerup` to become a tap. */
interface PendingTap {
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly pointerId: number;
  /** The hit host's rank at `pointerdown`. */
  readonly rank: number;
  readonly scrollTop: number;
  readonly shiftKey: boolean;
  readonly x: number;
  readonly y: number;
}

type PressModifiers = Pick<PointerEvent, 'ctrlKey' | 'metaKey' | 'shiftKey'>;

/** Selects (and, for a plain press, activates) `rank` as a pointer press with `mods` held. */
function pressRow<Row>(s: VListState<Row>, rank: number, mods: PressModifiers): void {
  // The window may have shrunk since the rank was read (a deferred tap reads it at down time).
  if (rank < 0 || rank >= s.count) return;
  // Modifier-clicks build a multi-selection without opening the row.
  if (mods.ctrlKey || mods.metaKey) {
    toggleSelection(s, rank);
    return;
  }
  if (mods.shiftKey) {
    selectRange(s, rank);
    return;
  }
  selectIndex(s, rank);
  // A plain tap both moves the cursor and opens the row: touch has no separate "activate" gesture.
  s.options.onActivate?.(s.selected.peek(), rowAt(s, s.selected.peek()));
}

/**
 * Mouse presses (and synthetic events with no `pointerType`) select and activate on `pointerdown`.
 * Touch and pen presses only do so on the same pointer's `pointerup`: until then the browser may
 * still claim the contact as a pan, which ends in `pointercancel`, and a scroll is not a tap. The
 * `pointermove`/`pointerup`/`pointercancel` listeners exist only while such a contact is pending.
 */
export function createPointerInput<Row>(s: VListState<Row>, container: HTMLElement): PointerInput {
  const doc = container.ownerDocument;
  let pending: PendingTap | null = null;

  const cancel = (): void => {
    if (pending === null) return;
    pending = null;
    doc.removeEventListener('pointermove', onMove, true);
    doc.removeEventListener('pointerup', onUp, true);
    doc.removeEventListener('pointercancel', onCancel, true);
  };

  const onMove = (e: PointerEvent): void => {
    if (pending === null || e.pointerId !== pending.pointerId) return;
    if (Math.hypot(e.clientX - pending.x, e.clientY - pending.y) > TAP_SLOP_PX) cancel();
  };

  const onUp = (e: PointerEvent): void => {
    if (pending === null || e.pointerId !== pending.pointerId) return;
    const tap = pending;
    cancel();
    if (Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > TAP_SLOP_PX) return;
    // A scroll during the contact (a pan, or a tap that only stopped momentum) is not a tap.
    if (container.scrollTop !== tap.scrollTop) return;
    pressRow(s, tap.rank, tap);
  };

  const onCancel = (e: PointerEvent): void => {
    if (pending !== null && e.pointerId === pending.pointerId) cancel();
  };

  const handlePointerDown = (e: PointerEvent): void => {
    const deferred = e.pointerType !== 'mouse' && e.pointerType !== '';
    if (deferred && !e.isPrimary) {
      // A second finger turns the contact into a pinch or multi-finger pan; neither is a tap.
      cancel();
      return;
    }
    // Right/middle-click and non-primary pointer buttons must not move the cursor or activate a
    // row; only the primary button (0) does.
    if (e.button !== 0) return;
    // A press on a cell's field or the open inline editor belongs to that control.
    if (fromRowControl(e, ROW_FIELD)) return;
    // A click must land on an actual pooled data row host to select/activate. `[data-rowindex]`
    // (not `[role="row"]`, which the header also carries) excludes the header and empty space below
    // the last row (or, on platforms with overlay-less scrollbars, the scrollbar itself), which
    // deliver pointerdown with target === the container.
    const host = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-rowindex]');
    if (!host) return;
    // The rank is the hit host's, not one derived from the pointer's y: while a re-rank slide
    // runs, a host is drawn away from its layout slot, and the click belongs to the row under the
    // pointer, not to whichever row's slot that y is. A deferred tap keeps this rank to its
    // `pointerup` for the same reason.
    const rank = Number(host.dataset.rowindex);
    if (rank < 0 || rank >= s.count) return;
    if (!deferred) {
      pressRow(s, rank, e);
      return;
    }
    cancel();
    pending = {
      pointerId: e.pointerId,
      rank,
      x: e.clientX,
      y: e.clientY,
      scrollTop: container.scrollTop,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      shiftKey: e.shiftKey,
    };
    // Capture phase on the document: a touch `pointerup` targets the pressed host only while it
    // stays connected, and a consumer's `stopPropagation` inside a cell must not strand the tap.
    doc.addEventListener('pointermove', onMove, true);
    doc.addEventListener('pointerup', onUp, true);
    doc.addEventListener('pointercancel', onCancel, true);
  };

  return { handlePointerDown, cancel };
}
