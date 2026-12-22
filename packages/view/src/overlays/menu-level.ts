// The single-level menu behavior `MenuElement`, `ContextMenuElement` and `MenubarElement` share: the
// in-level keyboard model, the roving highlight, the `aria-disabled` check, and the content
// listeners. Keeping one copy keeps the three consistent (e.g. all of them guard disabled items).
// Internal: not re-exported from `overlays/index.ts` or the package barrel.
//
// Disabled items use `aria-disabled`, never the native `disabled` attribute: these are role-based,
// non-native controls. Two mechanisms, one per activation path: (1) keyboard Enter/Space never calls
// `.click()` on a disabled item; (2) a direct pointer click is intercepted in the capture phase on the
// content, registered before any item's own bubble-phase click listener, and stopped there. Capture
// always reaches an ancestor before its descendant target, so the caller's handler (and the
// dismiss-on-activate click below) never sees it. A disabled item stays in the roving sequence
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
import { hasCommandModifier } from '../modifier-keys.js';
import type { Dispose } from '../signals.js';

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

/** An item's own label: `aria-label` when it has one, otherwise its text without nested submenu
 * content, `aria-hidden` children or comments (a rendered template leaves markers), with whitespace
 * collapsed. */
export function menuItemLabel(item: HTMLElement): string {
  let text = item.getAttribute('aria-label') ?? '';
  if (!text) {
    for (const node of item.childNodes) {
      if (node.nodeType === Node.COMMENT_NODE) continue;
      if (
        node.nodeType === Node.ELEMENT_NODE &&
        (node as Element).matches('[data-menu-content], [aria-hidden="true"]')
      ) {
        continue;
      }
      text += node.textContent ?? '';
    }
  }
  return text.replaceAll(/\s+/g, ' ').trim();
}

/** True for a key press that types a character: one printable character other than Space (which
 * activates). The menus' keydown handlers have already returned on Ctrl, Meta and Alt chords. */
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
  items[next]?.focus();
}

export interface MenuContentBinding {
  /** Close the menu; `restoreFocus` returns focus to the trigger. */
  readonly close: (restoreFocus: boolean) => void;
  /** Move focus to the trigger without closing — run in the click's capture phase, see `onClickCapture`. */
  readonly focusTrigger: () => void;
  /** The level's items, in order. */
  readonly items: () => HTMLElement[];
  /** Selector matching this level's items, for resolving an event target to its item. */
  readonly itemSelector: string;
}

/**
 * Install the flat-menu content listeners on `content`: the {@link menuKeyIntent} keyboard model,
 * the capture-phase disabled-click stop, activate-then-close on item click (checkbox and radio items
 * stay open), type-ahead, and pointer-follows-highlight. Returns the {@link Dispose} that removes them.
 */
export function bindMenuContent(
  content: HTMLElement,
  { close, focusTrigger, itemSelector, items }: MenuContentBinding
): Dispose {
  const typeAhead = new MenuTypeAhead();
  const itemOf = (event: Event): HTMLElement | null =>
    (event.target as HTMLElement).closest<HTMLElement>(itemSelector);

  const onKeydown = (event: KeyboardEvent): void => {
    // Option+Tab moves focus in Safari, so Tab still closes the menu.
    if (event.key !== 'Tab' && hasCommandModifier(event)) return;
    const list = items();
    const current = list.findIndex((item) => item.getAttribute('tabindex') === '0');
    const intent = menuKeyIntent(event.key, current, list.length);
    if (!intent) {
      const index = typeAhead.match(event, list, current);
      if (index !== null) {
        event.preventDefault();
        applyRovingHighlight(list, index);
      }
      return;
    }
    // Tab keeps its default: closing synchronously restores focus to the trigger before the browser
    // computes Tab's target, so focus moves on from there.
    if (event.key !== 'Tab') event.preventDefault();
    switch (intent.kind) {
      case 'move':
        applyRovingHighlight(list, intent.index);
        break;
      case 'activate': {
        const active = list[current];
        if (active && !isMenuItemDisabled(active)) active.click();
        break;
      }
      case 'close':
        close(intent.restoreFocus);
        break;
    }
  };

  const onClickCapture = (event: MouseEvent): void => {
    const item = itemOf(event);
    if (!item) return;
    if (isMenuItemDisabled(item)) {
      event.stopPropagation();
      return;
    }
    // Capture runs before the item's own click handler. An item handler that opens a modal makes the
    // overlay record `document.activeElement` as its focus-restore target; at that moment it is this
    // roving-focused item, which is hidden the instant the menu closes right after, so focus would be
    // lost to <body> when the modal is dismissed. Moving focus to the trigger first (the menu stays
    // open, so the handler still runs against a visible menu) gives it a surviving target.
    // A checkable item keeps the menu open, so focus stays on it.
    if (!isCheckableMenuItem(item)) focusTrigger();
  };

  // Any activation of a non-disabled item (pointer, or the synthetic click from Enter/Space) closes
  // the menu and returns focus to the trigger, except a checkbox or radio item. A disabled item's
  // click is stopped upstream; the guard here keeps that true if listener ordering ever changes.
  const onClick = (event: MouseEvent): void => {
    const item = itemOf(event);
    if (item && !isMenuItemDisabled(item) && !isCheckableMenuItem(item)) close(true);
  };

  // APG: the highlight follows the pointer, so the row under the cursor reads as "will activate if I
  // click", and moves the roving tabindex + focus with it so keyboard navigation continues from the
  // hovered row. Guarded so bubbling from an item's descendants, or moves within the already-
  // highlighted row, don't churn.
  const onPointerOver = (event: PointerEvent): void => {
    const item = itemOf(event);
    if (!item || !content.contains(item) || item.getAttribute('tabindex') === '0') return;
    const list = items();
    const index = list.indexOf(item);
    if (index >= 0) applyRovingHighlight(list, index);
  };

  content.addEventListener('keydown', onKeydown);
  // Capture before bubble, both registered before the caller's own item click handlers are reached.
  content.addEventListener('click', onClickCapture, true);
  content.addEventListener('click', onClick);
  content.addEventListener('pointerover', onPointerOver);
  return () => {
    content.removeEventListener('keydown', onKeydown);
    content.removeEventListener('click', onClickCapture, true);
    content.removeEventListener('click', onClick);
    content.removeEventListener('pointerover', onPointerOver);
  };
}
