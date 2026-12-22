// A generic, standalone, accessible roving-tabindex primitive built as a ReactiveController. Unlike
// the roving focus built into virtual-list.ts (a deliberately reduced row-level `role="grid"`
// scope), this is a reusable primitive with no app coupling: it takes injected accessors for its
// container and its focusable items and owns nothing else.
//
// Pattern: listbox / option with `aria-selected` (WAI-ARIA APG "Listbox" and "Keyboard
// Interaction"). A listbox rather than menu/menuitem because a listbox is the neutral "a set of
// items, one active/selected" collection that generalizes across consumers, whereas menu/menuitem
// carries menu-invocation and dismiss-on-activate semantics that belong to a specific widget, not a
// generic focus manager.
//
// Focus model: roving tabindex. Exactly one item carries `tabindex="0"` (the active item, reachable
// by Tab), every other carries `tabindex="-1"` (reachable only via the arrow keys this controller
// handles), which is the standard technique for making a composite widget a single Tab stop. This
// invariant is re-applied on every host re-render, not only at connect/keyboard-move time:
// `hostUpdated` re-runs `applyRoles`/`applyActive` against the current `options.items()` so a
// filtered/re-rendered item set (the normal case for the signal-driven views this attaches to) never
// leaves new items without a role or extra Tab stops behind, and it does not move focus.
import { hasCommandModifier } from './modifier-keys.js';
import type { ReactiveController, ReactiveControllerHost } from './reactive-controller.js';

/** Construction options for {@link RovingTabindexController}. */
export interface RovingTabindexOptions {
  /** The listbox container the keydown listener attaches to; gets `role="listbox"`. */
  container: () => HTMLElement | null;
  /** The focusable items, in DOM order; each gets `role="option"` + managed tabindex/aria-selected. */
  items: () => HTMLElement[];
  /**
   * Called when Enter or Space is pressed on an item (the keyboard counterpart of a click on it),
   * with that item and its index. It fires once per press and ignores key repeat. With this option set,
   * the controller also cancels the key's default (Space would otherwise scroll the page); without
   * it, Enter and Space are left alone. A key pressed in an element nested inside an item (a button
   * in the row, say) belongs to that element and does not activate the item.
   */
  onActivate?: (index: number, item: HTMLElement) => void;
  /** Notified after the active item changes (keyboard move). Not called for the initial application. */
  onActiveChange?: (index: number, item: HTMLElement) => void;
}

/**
 * Manages roving-tabindex focus (arrow-key navigation) over a set of items as a listbox. On connect it applies the listbox
 * roles and the initial tabindex/aria-selected state (item 0 active); it handles ArrowUp/ArrowDown to
 * move the active item and Home/End to jump to the ends, clamping at the bounds (no wrap, as a
 * deterministic default; a consumer wanting wrap can layer it via `onActiveChange`). With `onActivate`
 * set, Enter and Space on an item call it, so an item selected by click is selectable by keyboard too. Each move updates
 * `tabindex`/`aria-selected` and moves real DOM focus to the newly-active item. The keydown listener
 * is attached in `hostConnected` and detached in `hostDisconnected`, like every other controller.
 *
 * `hostUpdated` re-applies roles and re-syncs the roving tabindex on every host re-render. This is
 * needed because `options.items()` is a live accessor over a signal-driven view: items can be added,
 * removed, filtered, or reordered after connect, and a re-render is the only signal this controller
 * gets that the set may have changed. It re-runs `applyRoles` (so newly-added items get
 * `role="option"`) and re-syncs the roving tabindex without moving focus or firing `onActiveChange`,
 * both of which are reserved for actual keyboard moves. The controller tracks the active item and derives its index:
 * after a reorder or filter the tab stop stays on the same element and `active` re-resolves to its
 * new index; only when that element is gone does the old index (re-clamped) pick the next.
 */
export class RovingTabindexController implements ReactiveController {
  private activeIndex = 0;
  private activeItem: HTMLElement | null = null;
  /** The element the keydown/focusin listeners are on; the template may replace the container. */
  private attachedTo: HTMLElement | null = null;

  constructor(
    host: ReactiveControllerHost,
    private readonly options: RovingTabindexOptions
  ) {
    host.addController(this);
  }

  hostConnected(): void {
    this.attach(this.options.container());
    this.applyRoles();
    this.applyActive(this.resolveActiveIndex(), false);
  }

  hostDisconnected(): void {
    this.attach(null);
  }

  /** Move the listeners to `container`; a no-op when they are already there. */
  private attach(container: HTMLElement | null): void {
    if (container === this.attachedTo) return;
    this.attachedTo?.removeEventListener('keydown', this.handleKeydown);
    this.attachedTo?.removeEventListener('focusin', this.handleFocusin);
    container?.addEventListener('keydown', this.handleKeydown);
    container?.addEventListener('focusin', this.handleFocusin);
    this.attachedTo = container;
  }

  hostUpdated(): void {
    // The host re-rendered: items() may have added, removed, filtered, or reordered items.
    // Re-apply the listbox roles so new items get role="option", and re-sync the roving tabindex
    // (exactly one tabindex="0") on the same active item at its new index. moveFocus=false: a
    // re-render must never steal focus.
    this.attach(this.options.container()); // follow a container the template replaced
    this.applyRoles();
    this.applyActive(this.resolveActiveIndex(), false);
  }

  /** The index of the currently active (tabbable) item. */
  get active(): number {
    return this.activeIndex;
  }

  private applyRoles(): void {
    this.options.container()?.setAttribute('role', 'listbox');
    for (const item of this.options.items()) item.setAttribute('role', 'option');
  }

  /** The active item's current index; the remembered index (re-clamped by `applyActive`)
   *  when that item has left the set or none was resolved yet. */
  private resolveActiveIndex(): number {
    const index = this.activeItem ? this.options.items().indexOf(this.activeItem) : -1;
    return index === -1 ? this.activeIndex : index;
  }

  /** Set exactly one active item: tabindex 0 + aria-selected true on it, tabindex -1 + false on the
   *  rest. Clamps `index` into range and (when `moveFocus`) moves DOM focus to the active element. */
  private applyActive(index: number, moveFocus: boolean): void {
    const items = this.options.items();
    if (items.length === 0) return;
    const next = Math.max(0, Math.min(index, items.length - 1));
    this.activeIndex = next;
    this.activeItem = items[next] ?? null;
    items.forEach((item, i) => {
      const isActive = i === next;
      item.setAttribute('tabindex', isActive ? '0' : '-1');
      item.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });
    if (moveFocus) {
      const active = items[next];
      if (active) {
        active.focus();
        this.options.onActiveChange?.(next, active);
      }
    }
  }

  /** Focus entering an item by pointer or `.focus()` makes it the active item. Never moves
   *  focus and never fires `onActiveChange` (a keyboard-move callback); non-item targets are ignored. */
  private readonly handleFocusin = (event: FocusEvent): void => {
    const target = event.target as Node | null;
    if (!target) return;
    const index = this.options.items().findIndex((item) => item.contains(target));
    if (index !== -1) this.applyActive(index, false);
  };

  /** Enter or Space on an item itself: report it through `onActivate`, once per press. */
  private handleActivationKey(event: KeyboardEvent, items: HTMLElement[]): void {
    const { onActivate } = this.options;
    if (!onActivate) return;
    const index = items.indexOf(event.target as HTMLElement);
    const item = items[index];
    if (!item) return; // a nested control or the container itself: not an activation of an item
    event.preventDefault(); // Space would scroll, Enter would submit a surrounding form
    if (!event.repeat) onActivate(index, item);
  }

  private readonly handleKeydown = (event: KeyboardEvent): void => {
    if (hasCommandModifier(event)) return;
    const items = this.options.items();
    if (items.length === 0) return;
    if (event.key === 'Enter' || event.key === ' ') {
      this.handleActivationKey(event, items);
      return;
    }
    const last = items.length - 1;
    const current = this.resolveActiveIndex(); // start from the active item's current place
    let next: number;
    switch (event.key) {
      case 'ArrowDown':
        next = current + 1;
        break;
      case 'ArrowUp':
        next = current - 1;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = last;
        break;
      default:
        return; // not ours: leave the event (and its default) untouched
    }
    event.preventDefault();
    this.applyActive(next, true);
  };
}
