// The single-level menu behavior `MenuElement`, `ContextMenuElement` and `MenubarElement` share
// through `menu-tree.ts`: the in-level keyboard model, the roving highlight, type-ahead and the
// `aria-disabled` and checkable-item checks.
// Internal: not re-exported from `overlays/index.ts` or the package barrel.
//
// Disabled items use `aria-disabled`, never the native `disabled` attribute: these are role-based,
// non-native controls. `menu-tree.ts` never activates one; it stays in the roving sequence
// (highlightable, focusable, announced): WAI-ARIA APG permits keeping it navigable so its existence
// stays discoverable.
//
// Checkable items. An item the caller marks `role="menuitemcheckbox"` or `role="menuitemradio"` keeps
// that role (every other item is given `menuitem`), and activating it runs the caller's handler
// without closing the menu or moving focus, so a "Show grid" toggle or a "Sort by" radio set can be
// changed more than once per opening (APG Menu: checkable items do not dismiss). `aria-checked` is
// the caller's to keep current, the same way a disabled item's `aria-disabled` is.
//
// Type-ahead. A printable character moves the highlight to the next item whose label starts with it;
// typing the same character again cycles through the matches, and a quick run of different characters
// matches as a prefix. The buffer clears after `TYPE_AHEAD_RESET_MS` without a key.
import { scrollActiveIntoView } from './list-active-index.js';

/** What a key press inside an open menu level asks for. `null`: not a menu key (or no items). */
export type MenuKeyIntent =
  | { readonly kind: 'activate' }
  | { readonly kind: 'close'; readonly restoreFocus: boolean }
  | { readonly index: number; readonly kind: 'move' }
  | null;

/**
 * The in-level menu keyboard model (WAI-ARIA APG Menu): ArrowUp/Down move the highlight, clamped at
 * both ends; Home/End jump to the first/last item; Enter/Space activate; Escape and Tab close and
 * restore focus (a menu is one interaction context, so Tab leaves it rather than moving through it).
 * `current` is the highlighted index, or -1 when nothing is highlighted.
 */
export function menuKeyIntent(key: string, current: number, count: number): MenuKeyIntent {
  if (count === 0) return null;
  switch (key) {
    case 'ArrowDown':
      return { index: Math.min(current + 1, count - 1), kind: 'move' };
    case 'ArrowUp':
      return { index: Math.max(current - 1, 0), kind: 'move' };
    case 'Home':
      return { index: 0, kind: 'move' };
    case 'End':
      return { index: count - 1, kind: 'move' };
    case 'Enter':
    case ' ':
      return { kind: 'activate' };
    case 'Escape':
    case 'Tab':
      return { kind: 'close', restoreFocus: true };
    default:
      return null;
  }
}

/** True for an item the caller marked `role="menuitemcheckbox"` or `role="menuitemradio"`; see the
 * module header on checkable items. */
export function isCheckableMenuItem(item: HTMLElement): boolean {
  const role = item.getAttribute('role');
  return role === 'menuitemcheckbox' || role === 'menuitemradio';
}

/** Give `item` its `menuitem` role, unless the caller already made it a checkbox or radio item. */
export function ensureMenuItemRole(item: HTMLElement): void {
  if (!isCheckableMenuItem(item)) item.setAttribute('role', 'menuitem');
}

/** How long a pause ends a type-ahead run. */
const TYPE_AHEAD_RESET_MS = 700;

/** An item's label: `aria-label` when it has one, otherwise its text without `aria-hidden` children or
 * comments (a rendered template leaves markers), with whitespace collapsed. */
function menuItemLabel(item: HTMLElement): string {
  let text = item.getAttribute('aria-label') ?? '';
  if (!text) {
    for (const node of item.childNodes) {
      if (node.nodeType === Node.COMMENT_NODE) continue;
      if (
        node.nodeType === Node.ELEMENT_NODE &&
        (node as Element).getAttribute('aria-hidden') === 'true'
      ) {
        continue;
      }
      text += node.textContent ?? '';
    }
  }
  return text.replaceAll(/\s+/g, ' ').trim();
}

/** True for a key press that types a character: one printable character other than Space (which
 * activates). The menus' keydown handler has already returned on Ctrl, Meta and Alt chords. */
function isTypeAheadKey(event: KeyboardEvent): boolean {
  return event.key.length === 1 && event.key !== ' ' && !event.isComposing;
}

/**
 * The type-ahead buffer of one menu. `match` returns the index of the item to highlight for a
 * printable key press, or null when the key is not a typing key or no label matches. A single new
 * character, or the same character repeated, searches from the item after `current` and wraps, so
 * repeating it cycles through the matches; a longer run of different characters is a prefix that may
 * keep the current item.
 */
export class MenuTypeAhead {
  #buffer = '';
  #at = 0;

  public match(
    event: KeyboardEvent,
    items: readonly HTMLElement[],
    current: number
  ): number | null {
    if (!isTypeAheadKey(event)) return null;
    const now = performance.now();
    const char = event.key.toLocaleLowerCase();
    this.#buffer = now - this.#at > TYPE_AHEAD_RESET_MS ? char : this.#buffer + char;
    this.#at = now;
    const repeated = Array.from(this.#buffer).every((c) => c === char);
    const needle = repeated ? char : this.#buffer;
    const start = repeated ? current + 1 : Math.max(current, 0);
    const count = items.length;
    for (let i = 0; i < count; i += 1) {
      const index = (start + i) % count;
      const item = items[index];
      if (item && menuItemLabel(item).toLocaleLowerCase().startsWith(needle)) return index;
    }
    return null;
  }

  /** Forget the typed characters, e.g. when another menu level opens. */
  public reset(): void {
    this.#buffer = '';
    this.#at = 0;
  }
}

/** True when the item is flagged `aria-disabled="true"`; see the module header on disabled items. */
export function isMenuItemDisabled(item: HTMLElement): boolean {
  return item.getAttribute('aria-disabled') === 'true';
}

/** Move the roving highlight to `index` (clamped): that item becomes the single tabbable, focused
 * item and carries `data-highlighted` (ADR-0008 boolean seam); every other item is un-highlighted. */
export function applyRovingHighlight(items: readonly HTMLElement[], index: number): void {
  const next = Math.max(0, Math.min(index, items.length - 1));
  items.forEach((item, i) => {
    const active = i === next;
    // Items rendered after connect (a conditional `${can ? html`…` : nothing}`) were never wired by
    // `connectedCallback`; the highlight runs on every open, so it is the one place that sees them all.
    if (!item.hasAttribute('role')) item.setAttribute('role', 'menuitem');
    item.setAttribute('tabindex', active ? '0' : '-1');
    item.toggleAttribute('data-highlighted', active);
  });
  const item = items[next];
  if (!item) return;
  item.focus();
  // Firefox does not scroll to a focused item that is already partly in view.
  scrollActiveIntoView(item);
}
