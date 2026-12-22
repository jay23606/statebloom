// The opt-in `VirtualListOptions.keymap`: its key names, and the row preview its preview key drives.
// `runKeymapKey` in vlist-input.ts runs its keys.
import { rowAt, type VListState } from './vlist-state.js';
import type { VirtualListKeymap } from './vlist-types.js';

/** A preview key released this long (ms) after its press was held, not tapped. */
const HOLD_MS = 400;

/** Whether `e` is the key `name` names (see {@link VirtualListKeymap}), letter case aside. */
function matchesKey(name: string, e: KeyboardEvent): boolean {
  const key = e.key === ' ' ? 'space' : e.key.toLowerCase();
  return name.toLowerCase() === (e.shiftKey ? `shift+${key}` : key);
}

/** Which of the keymap's own keys `e` is, if any. A key named as both is the preview key. */
export function keymapAction<Row>(
  keymap: VirtualListKeymap<Row> | undefined,
  e: KeyboardEvent
): 'preview' | 'toggle' | undefined {
  if (!keymap || e.ctrlKey || e.metaKey || e.altKey) return undefined;
  if (keymap.preview && matchesKey(keymap.preview.key, e)) return 'preview';
  return keymap.toggleSelection?.some((name) => matchesKey(name, e)) ? 'toggle' : undefined;
}

/** The preview key went down: open the preview, or start the press that closes the open one. */
export function pressPreview<Row>(s: VListState<Row>, e: KeyboardEvent): void {
  if (e.repeat) {
    if (s.previewPress) s.previewPress.held = true;
  } else if (s.count > 0) {
    s.previewPress = { at: e.timeStamp, code: e.code, held: s.preview !== null };
    if (!s.preview) showPreview(s);
  }
}

function showPreview<Row>(s: VListState<Row>): void {
  const rank = s.selected.peek();
  const row = rowAt(s, rank);
  s.preview = { rank, row };
  s.options.keymap?.preview?.onPreview(rank, row, true);
}

/**
 * Point an open preview at the cursor after the cursor moved or a delta was applied. A row that only
 * left the data window (the list was scrolled away from it) stays previewed.
 */
export function followPreview<Row>(s: VListState<Row>): void {
  if (!s.preview) return;
  const rank = s.selected.peek();
  const row = rowAt(s, rank);
  if (rank >= s.count) closePreview(s);
  else if (rank !== s.preview.rank || (row && row !== s.preview.row)) showPreview(s);
}

/** Close the preview, if one is open, and forget the key press that may be holding it. */
export function closePreview<Row>(s: VListState<Row>): void {
  const shown = s.preview;
  s.preview = null;
  s.previewPress = null;
  if (shown) s.options.keymap?.preview?.onPreview(shown.rank, shown.row, false);
}

/**
 * The preview key went up, or (a blur) the grid lost focus while it was down. A tap that opened the
 * preview leaves it open; the end of a hold, and a tap on an open preview, close it.
 */
export function endPreviewPress<Row>(s: VListState<Row>, e: FocusEvent | KeyboardEvent): void {
  const press = s.previewPress;
  if (!press) return;
  if ('code' in e) {
    // By physical key: `key` changes when Shift goes up before the key it modified.
    if (e.code !== press.code) return;
    if (!press.held && e.timeStamp - press.at < HOLD_MS) {
      s.previewPress = null;
      return;
    }
  }
  closePreview(s);
}
