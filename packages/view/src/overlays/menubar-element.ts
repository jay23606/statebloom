// The horizontal application-menubar primitive: the WAI-ARIA APG "Menubar" pattern
// (https://www.w3.org/WAI/ARIA/apg/patterns/menubar/), shadcn's `Menubar`. Roving tabindex across a
// row of top-level commands, each opening its own dropdown. Submenu support lives here, not in the
// single-level `menu-element.ts`; the in-level keyboard model comes from `menu-level.ts`. Rationale
// for each section below is in packages/view/DESIGN.md.
//
// The DOM contract: one recursive shape at every depth. An owner is any item whose direct child is a
// `[data-menu-content]`; a level's items are those whose nearest `[data-menu-content]` is its own, so
// they may be grouped (`role="group"`) and deeper items never leak into a shallower level. An item
// that owns a submenu is not a `<button>`. An open owner with no `aria-label` or `aria-labelledby`
// carries its label as `aria-label`, so the popup inside it is not read into its name.
//
// ```html
// <sb-menubar aria-label="Application menu">
//   <div data-menubar-item>File
//     <div data-menu-content>
//       <button data-menu-item>New</button>
//       <div data-menu-item>Open Recent
//         <div data-menu-content><button data-menu-item>doc1.txt</button></div>
//       </div>
//       <button data-menu-item aria-disabled="true">Print</button>
//     </div>
//   </div>
//   <div data-menubar-item>Edit …</div>
// </sb-menubar>
// ```
//
// The menubar-distinguishing behavior. With a menu open, the open-direction key opens the highlighted
// item's submenu if it has one, at any depth; otherwise it hops to the next top-level menu (wrapping)
// at depth 0 and does nothing deeper. The close-direction key steps out one level at depth > 0 and
// hops to the previous top-level menu at depth 0.
//
// RTL: only the inline axis inverts, read per keystroke via `resolveTextDirection(this)`, never
// cached. Roving traversal, the lateral hop and submenu open/close swap; ArrowUp/ArrowDown/Home/End
// never do. The top-level `'bottom-start'` needs no handling (floating-ui mirrors `start`); a
// submenu's placement is the physical `'right-start'` (ltr) / `'left-start'` (rtl).
//
// Disabled items: `aria-disabled`, never `disabled`, checked in `#openAt` and `#onClickCapture`;
// they stay keyboard-reachable. No live region. Headless: no markup or classes, only the
// `data-state`/`data-highlighted` seams.
import { AriaDefaults } from '../aria-defaults.js';
import { AnchorController, type Placement } from '../anchor-controller.js';
import { defineElement, tag as resolveTag } from '../define-element.js';
import { HTMLElementBase } from '../html-element-base.js';
import { hasCommandModifier } from '../modifier-keys.js';
import { resolveTextDirection } from '../text-direction.js';
import type { Dispose } from '../signals.js';
import {
  applyRovingHighlight,
  ensureMenuItemRole,
  isCheckableMenuItem,
  isMenuItemDisabled,
  menuItemLabel,
  MenuTypeAhead,
  menuKeyIntent,
} from './menu-level.js';
import {
  initPopoverContent,
  listenOutsidePointer,
  nameFromOwner,
  setPopoverVisible,
} from './popover-visibility.js';

/** One currently-open level: the `role="menu"` content and the item that owns it (a top-level item at
 * depth 0, or a submenu-owning item at depth > 0). */
interface OpenLevel {
  readonly content: HTMLElement;
  /** The `aria-label` set on `owner` for as long as the level is open. */
  readonly label: string | null;
  readonly owner: HTMLElement;
}

/**
 * Headless menubar element. Design rationale (submenu-support placement, the DOM contract, RTL,
 * disabled items): packages/view/DESIGN.md; worked light-DOM example: the module header.
 */
export class MenubarElement extends HTMLElementBase {
  #activeTopIndex = 0;
  readonly #anchors = new Map<HTMLElement, AnchorController>();
  #openLevels: OpenLevel[] = [];
  #disposeOutside: Dispose | null = null;
  readonly #typeAhead = new MenuTypeAhead();
  // This element extends `HTMLElementBase`, not `CompoundHostElement`, so it holds its own writer
  // rather than inheriting the `ariaDefaults` accessor. `AriaDefaults` attaches its
  // `ElementInternals` lazily, so constructing it here costs nothing until the first `set()`.
  readonly #ariaDefaults = new AriaDefaults(this);

  public connectedCallback(): void {
    this.#ariaDefaults.set('role', 'menubar');
    const topItems = this.#topItems();
    if (topItems.length === 0) return;

    // As in menu-element.ts: a disconnect while open (e.g. a lit-html reorder, which is a
    // disconnect+reconnect) must not leave stale open-state bookkeeping against the
    // freshly-reset-closed DOM `#initOwner` is about to (re)produce below.
    for (const anchor of this.#anchors.values()) anchor.stop();
    this.#anchors.clear();
    this.#openLevels = [];
    this.#activeTopIndex = 0;

    topItems.forEach((item) => {
      item.setAttribute('role', 'menuitem');
      this.#initOwner(item, 0);
    });
    this.#setActiveTop(0);

    this.addEventListener('keydown', this.#onKeydown);
    // Capture before bubble, both before any caller-supplied item click handler; see module header
    // "Disabled items".
    this.addEventListener('click', this.#onClickCapture, true);
    this.addEventListener('click', this.#onClick);
    this.addEventListener('pointerover', this.#onPointerOver);
  }

  public disconnectedCallback(): void {
    this.removeEventListener('keydown', this.#onKeydown);
    this.removeEventListener('click', this.#onClickCapture, true);
    this.removeEventListener('click', this.#onClick);
    this.removeEventListener('pointerover', this.#onPointerOver);
    this.#disposeOutside?.();
    this.#disposeOutside = null;
    for (const anchor of this.#anchors.values()) anchor.stop();
    this.#anchors.clear();
    for (const level of this.#openLevels) this.#unlabel(level);
    this.#openLevels = [];
  }

  // ── Structural helpers ────────────────────────────────────────────────────────────────────────────

  #topItems(): HTMLElement[] {
    return Array.from(this.querySelectorAll<HTMLElement>(':scope > [data-menubar-item]'));
  }

  #levelItems(content: HTMLElement): HTMLElement[] {
    return Array.from(content.querySelectorAll<HTMLElement>('[data-menu-item]')).filter(
      (item) => item.closest('[data-menu-content]') === content
    );
  }

  #ownedContent(item: HTMLElement): HTMLElement | null {
    return item.querySelector<HTMLElement>(':scope > [data-menu-content]');
  }

  /** Recursively wires an owner item (top-level or nested submenu-owning) and its owned content, then
   * recurses into every item the content itself contains; see module header "The DOM contract". */
  #initOwner(item: HTMLElement, depth: number): void {
    const content = this.#ownedContent(item);
    if (!content) return;

    item.setAttribute('aria-haspopup', 'menu');
    item.setAttribute('aria-expanded', 'false');
    const id = initPopoverContent(content, 'sb-menubar-content', { role: 'menu' });
    item.setAttribute('aria-controls', id);
    this.#nameLevel(item, content);

    this.#anchors.get(content)?.stop();
    this.#anchors.set(
      content,
      new AnchorController(null, {
        floating: () => content,
        // depth 0 (a top-level dropdown): plain 'bottom-start'. floating-ui mirrors the cross-axis
        // 'start' alignment under rtl (see module header), so no direction read is needed here, the
        // same un-mirrored default as menu-element.ts/context-menu-element.ts.
        // depth > 0 (a submenu): the physical side is the decision; see the module header's RTL
        // section on submenu placement.
        placement: (): Placement =>
          depth === 0
            ? 'bottom-start'
            : resolveTextDirection(this) === 'rtl'
              ? 'left-start'
              : 'right-start',
        reference: () => item,
      })
    );

    for (const child of this.#levelItems(content)) {
      ensureMenuItemRole(child);
      child.setAttribute('tabindex', '-1');
      this.#initOwner(child, depth + 1);
    }
  }

  /** Name a level after its owner. The owner contains the level, so pointing `aria-labelledby` at it
   * would read the level's own items into the name; its label text is copied instead. */
  #nameLevel(owner: HTMLElement, content: HTMLElement): void {
    nameFromOwner(content, owner, menuItemLabel(owner));
  }

  /** The owner contains its open level, so name-from-content would read the level's name into the
   * owner's. Returns the label set, or null when the author named the owner or it has no text. */
  #labelOwner(owner: HTMLElement): string | null {
    if (owner.hasAttribute('aria-label') || owner.hasAttribute('aria-labelledby')) return null;
    const label = menuItemLabel(owner);
    if (!label) return null;
    owner.setAttribute('aria-label', label);
    return label;
  }

  /** Removed on close, or `menuItemLabel` would keep reading it after the text changed. A value the
   * caller has since replaced is theirs. */
  #unlabel({ owner, label }: OpenLevel): void {
    if (label !== null && owner.getAttribute('aria-label') === label) {
      owner.removeAttribute('aria-label');
    }
  }

  // ── Open/close ────────────────────────────────────────────────────────────────────────────────────

  /** Closes every open level from `depth` to the deepest currently open, deepest-first. Does not move
   * focus: callers decide that explicitly (opening a sibling vs. stepping out vs. dismissing wholesale
   * all want different focus targets). */
  #closeFrom(depth: number): void {
    for (let d = this.#openLevels.length - 1; d >= depth; d -= 1) {
      const level = this.#openLevels[d];
      if (!level) continue;
      level.owner.setAttribute('aria-expanded', 'false');
      setPopoverVisible(level.content, false);
      this.#anchors.get(level.content)?.stop();
      this.#unlabel(level);
    }
    this.#openLevels.length = Math.min(this.#openLevels.length, depth);
    if (this.#openLevels.length === 0) {
      this.#disposeOutside?.();
      this.#disposeOutside = null;
    }
  }

  /** Opens `owner`'s content as level `depth` (closing anything already open at or beyond `depth`
   * first), and highlights `focusIndex` within it. The single choke point every open path (keyboard,
   * click, hover) funnels through; see module header "Disabled items" for why that matters. */
  #openAt(owner: HTMLElement, depth: number, focusIndex: number): void {
    const content = this.#ownedContent(owner);
    if (!content || isMenuItemDisabled(owner)) return;
    this.#closeFrom(depth);
    this.#typeAhead.reset();
    this.#nameLevel(owner, content);
    const label = this.#labelOwner(owner);
    owner.setAttribute('aria-expanded', 'true');
    setPopoverVisible(content, true);
    this.#anchors.get(content)?.start();
    this.#disposeOutside ??= listenOutsidePointer(
      (target) => this.contains(target),
      () => this.#closeAll(false)
    );
    this.#openLevels[depth] = { content, owner, label };
    this.#highlight(content, focusIndex);
  }

  #openTopMenu(index: number, edge: 'first' | 'last'): void {
    const owner = this.#topItems()[index];
    if (!owner) return;
    const content = this.#ownedContent(owner);
    // The target cannot open (no menu, or disabled): the menu that was open still closes, and focus
    // lands on the target so the roving tab stop and the focused item stay the same one.
    if (!content || isMenuItemDisabled(owner)) {
      this.#closeFrom(0);
      owner.focus();
      return;
    }
    const items = this.#levelItems(content);
    this.#openAt(owner, 0, edge === 'last' ? items.length - 1 : 0);
  }

  /** Steps out of submenu level `depth` (> 0): closes it and returns focus to the item that owns it
   * (`#openLevels[depth].owner`, e.g. closing the "Open Recent" submenu returns focus to the "Open
   * Recent" item itself; File gets none). Read before closing: `#closeFrom` truncates `#openLevels`. */
  #stepOut(depth: number): void {
    const owner = this.#openLevels[depth]?.owner ?? this.#topItems()[this.#activeTopIndex];
    this.#closeFrom(depth);
    owner?.focus();
  }

  #closeAll(focusTop: boolean): void {
    this.#closeFrom(0);
    if (focusTop) this.#topItems()[this.#activeTopIndex]?.focus();
  }

  /** Move the roving highlight to `index` within `content` (the shared `applyRovingHighlight`, the
   * same single-level behavior `menu-element.ts` uses). */
  #highlight(content: HTMLElement, index: number): void {
    applyRovingHighlight(this.#levelItems(content), index);
  }

  /** `#highlight()`'s tabindex + `data-highlighted` bookkeeping, one level up: exactly one top-level
   * item is tabbable/highlighted at a time. `data-highlighted` here means "the row roving focus
   * currently sits on", the same meaning it has for items inside an open level. A submenu owner's own
   * `data-highlighted` (from `#highlight()`) also means "its submenu is open", since opening a submenu
   * never changes which item was highlighted in the level above it; this gives top-level items the
   * same single CSS seam rather than a second one keyed off `aria-expanded`. */
  #setActiveTop(index: number): void {
    const items = this.#topItems();
    this.#activeTopIndex = Math.max(0, Math.min(index, items.length - 1));
    items.forEach((item, i) => {
      const active = i === this.#activeTopIndex;
      item.setAttribute('tabindex', active ? '0' : '-1');
      item.toggleAttribute('data-highlighted', active);
    });
  }

  #moveTop(fromIndex: number, direction: 1 | -1, openMenu: boolean): void {
    const items = this.#topItems();
    const length = items.length;
    if (length === 0) return;
    const next = (((fromIndex + direction) % length) + length) % length;
    this.#setActiveTop(next);
    if (openMenu) this.#openTopMenu(next, 'first');
    else items[next]?.focus();
  }

  #moveTopTo(index: number, openMenu: boolean): void {
    const items = this.#topItems();
    if (items.length === 0) return;
    this.#setActiveTop(index);
    if (openMenu) this.#openTopMenu(this.#activeTopIndex, 'first');
    else items[this.#activeTopIndex]?.focus();
  }

  #depthOf(item: HTMLElement): number | null {
    const content = item.closest<HTMLElement>('[data-menu-content]');
    if (!content) return null;
    const depth = this.#openLevels.findIndex((level) => level.content === content);
    return depth >= 0 ? depth : null;
  }

  // ── Keyboard ──────────────────────────────────────────────────────────────────────────────────────

  readonly #onKeydown = (event: KeyboardEvent): void => {
    // Option+Tab moves focus in Safari, so Tab still closes the menus.
    if (event.key !== 'Tab' && hasCommandModifier(event)) return;
    const target = event.target as HTMLElement;
    // §5j rule 5: resolved from computed style (falling back to a `[dir]` ancestor walk), read fresh on
    // every keystroke, never cached, so a runtime `dir` flip takes effect immediately.
    const rtl = resolveTextDirection(this) === 'rtl';
    const nextKey = rtl ? 'ArrowLeft' : 'ArrowRight';
    const prevKey = rtl ? 'ArrowRight' : 'ArrowLeft';
    const content = target.closest<HTMLElement>('[data-menu-content]');
    if (!content) {
      this.#onTopKeydown(event, target, nextKey, prevKey);
      return;
    }
    this.#onLevelKeydown(event, content, nextKey, prevKey);
  };

  /** Focus is on a bare top-level item with nothing open: the closed-menubar roving-tabindex model. */
  #onTopKeydown(event: KeyboardEvent, item: HTMLElement, nextKey: string, prevKey: string): void {
    const items = this.#topItems();
    const index = items.indexOf(item);
    if (index < 0) return;
    switch (event.key) {
      case nextKey:
        event.preventDefault();
        this.#moveTop(index, 1, false);
        break;
      case prevKey:
        event.preventDefault();
        this.#moveTop(index, -1, false);
        break;
      case 'Home':
        event.preventDefault();
        this.#moveTopTo(0, false);
        break;
      case 'End':
        event.preventDefault();
        this.#moveTopTo(items.length - 1, false);
        break;
      case 'ArrowDown':
      case 'Enter':
      case ' ':
        event.preventDefault();
        this.#setActiveTop(index);
        this.#openTopMenu(index, 'first');
        break;
      case 'ArrowUp':
        event.preventDefault();
        this.#setActiveTop(index);
        this.#openTopMenu(index, 'last');
        break;
      default:
        break;
    }
  }

  /** Focus is inside an open level (a top-level dropdown at depth 0, or a submenu at depth > 0). See
   * module header "The menubar-distinguishing behavior" for the depth-dependent next/prev-key rules. */
  #onLevelKeydown(
    event: KeyboardEvent,
    content: HTMLElement,
    nextKey: string,
    prevKey: string
  ): void {
    const depth = this.#openLevels.findIndex((level) => level.content === content);
    if (depth < 0) return;
    const items = this.#levelItems(content);
    if (items.length === 0) return;
    const currentIndex = items.findIndex((item) => item.getAttribute('tabindex') === '0');

    switch (event.key) {
      case nextKey: {
        event.preventDefault();
        const item = items[currentIndex];
        const owned = item && !isMenuItemDisabled(item) ? this.#ownedContent(item) : null;
        if (owned && item) {
          this.#openAt(item, depth + 1, 0);
        } else if (depth === 0) {
          this.#moveTop(this.#activeTopIndex, 1, true);
        }
        return;
      }
      case prevKey:
        event.preventDefault();
        if (depth > 0) this.#stepOut(depth);
        else this.#moveTop(this.#activeTopIndex, -1, true);
        return;
      default:
        break;
    }

    const intent = menuKeyIntent(event.key, currentIndex, items.length);
    if (!intent) {
      const index = this.#typeAhead.match(event, items, currentIndex);
      if (index !== null) {
        event.preventDefault();
        this.#highlight(content, index);
      }
      return;
    }
    switch (intent.kind) {
      case 'move':
        event.preventDefault();
        this.#highlight(content, intent.index);
        break;
      case 'activate': {
        event.preventDefault();
        const item = items[currentIndex];
        if (!item || isMenuItemDisabled(item)) break;
        const owned = this.#ownedContent(item);
        if (owned) this.#openAt(item, depth + 1, 0);
        else item.click();
        break;
      }
      case 'close':
        if (event.key === 'Tab') {
          // A menu is a single interaction context; Tab closes the whole tree rather than moving into
          // its items. No preventDefault (as in menu-level.ts): closing synchronously restores focus
          // to the top-level item before the browser computes Tab's default target, so Tab moves from
          // there and the menubar behaves as one Tab stop.
          this.#closeAll(intent.restoreFocus);
        } else {
          event.preventDefault();
          if (depth > 0) this.#stepOut(depth);
          else this.#closeAll(intent.restoreFocus);
        }
        break;
    }
  }

  // ── Pointer ───────────────────────────────────────────────────────────────────────────────────────

  readonly #onClickCapture = (event: MouseEvent): void => {
    const target = event.target as HTMLElement;
    const item = target.closest<HTMLElement>('[data-menu-item], [data-menubar-item]');
    if (item && isMenuItemDisabled(item)) {
      event.stopPropagation();
      return;
    }
    // A leaf item's handler may open a modal whose focus-restore target is `document.activeElement`;
    // move focus to the top-level owner first so that target survives the menu closing.
    if (
      item?.hasAttribute('data-menu-item') &&
      !this.#ownedContent(item) &&
      !isCheckableMenuItem(item)
    ) {
      this.#topItems()[this.#activeTopIndex]?.focus();
    }
  };

  readonly #onClick = (event: MouseEvent): void => {
    const target = event.target as HTMLElement;
    const item = target.closest<HTMLElement>('[data-menu-item], [data-menubar-item]');
    if (!item || isMenuItemDisabled(item)) return;
    // A dropdown is nested inside its owner, so a click on non-item content in it (a separator, a
    // label, padding) resolves to the owner; it is not a click on the owner itself.
    const content = target.closest<HTMLElement>('[data-menu-content]');
    if (content && item.contains(content)) return;
    const owned = this.#ownedContent(item);
    if (owned) {
      if (item.hasAttribute('data-menubar-item')) {
        const index = this.#topItems().indexOf(item);
        if (index >= 0) {
          this.#setActiveTop(index);
          this.#openTopMenu(index, 'first');
        }
      } else {
        const depth = this.#depthOf(item);
        if (depth !== null) this.#openAt(item, depth + 1, 0);
      }
      return;
    }
    // A checkbox or radio item keeps the menu open.
    if (isCheckableMenuItem(item)) return;
    // A leaf item's own click (real pointer, or the synthetic click from Enter/Space) closes the whole
    // tree and restores focus to its top-level owner: standard menu dismiss-on-activate, generalized
    // across depth.
    this.#closeAll(true);
  };

  // Pointer-follows-highlight within an open level (as in menu-element.ts/context-menu-element.ts),
  // plus one menubar-specific addition: hovering a different top-level item while a menu is already
  // open switches to it (the mouse equivalent of the lateral-traversal keys). Hovering a closed
  // menubar never opens anything or steals focus, the same guard every other primitive has against
  // mouse-driven focus theft on a merely-passed-over control.
  readonly #onPointerOver = (event: PointerEvent): void => {
    const target = event.target as HTMLElement;
    const item = target.closest<HTMLElement>('[data-menu-item], [data-menubar-item]');
    if (!item) return;
    if (item.hasAttribute('data-menubar-item')) {
      if (this.#openLevels.length === 0) return;
      const index = this.#topItems().indexOf(item);
      if (index >= 0 && index !== this.#activeTopIndex) {
        this.#setActiveTop(index);
        this.#openTopMenu(index, 'first');
      }
      return;
    }
    const content = item.closest<HTMLElement>('[data-menu-content]');
    if (!content || item.getAttribute('tabindex') === '0') return;
    const items = this.#levelItems(content);
    const index = items.indexOf(item);
    if (index >= 0) this.#highlight(content, index);
  };
}

/** StateBloom's default tag for the menubar (the `sb-*` prefix, ADR-0006 G4). */
export const MENUBAR_DEFAULT_TAG = 'sb-menubar';

/**
 * Register {@link MenubarElement} under `tag` (default {@link MENUBAR_DEFAULT_TAG}). Caller-invoked and
 * tree-shake-safe (never a module-load side-effect), guarded + idempotent via `defineElement`, like
 * `defineMenu`/`defineContextMenu`/`defineCommand`.
 */
export function defineMenubar(tag: `${string}-${string}` = resolveTag('menubar')): void {
  defineElement(tag, MenubarElement);
}

// The default-prefix tag (see `accordion.ts`).
declare global {
  interface HTMLElementTagNameMap {
    'sb-menubar': MenubarElement;
  }
}
