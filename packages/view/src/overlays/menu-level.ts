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
 * the capture-phase disabled-click stop, activate-then-close on item click, and pointer-follows-
 * highlight. Returns the {@link Dispose} that removes them.
 */
export function bindMenuContent(
  content: HTMLElement,
  { close, focusTrigger, itemSelector, items }: MenuContentBinding
): Dispose {
  const itemOf = (event: Event): HTMLElement | null =>
    (event.target as HTMLElement).closest<HTMLElement>(itemSelector);

  const onKeydown = (event: KeyboardEvent): void => {
    const list = items();
    const current = list.findIndex((item) => item.getAttribute('tabindex') === '0');
    const intent = menuKeyIntent(event.key, current, list.length);
    if (!intent) return;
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
    focusTrigger();
  };

  // Any activation of a non-disabled item (pointer, or the synthetic click from Enter/Space) closes
  // the menu and returns focus to the trigger. A disabled item's click is stopped upstream; the guard
  // here keeps that true if listener ordering ever changes.
  const onClick = (event: MouseEvent): void => {
    const item = itemOf(event);
    if (item && !isMenuItemDisabled(item)) close(true);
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
