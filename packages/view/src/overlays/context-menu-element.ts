// The right-click-triggered sibling of `menu-element.ts`: a `ContextMenu` next to the click-triggered
// dropdown `MenuElement`, as in Radix Themes and shadcn. Rationale for each section below is in
// packages/view/DESIGN.md.
//
// Pattern: WAI-ARIA APG Menu Button (https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/), as in
// `MenuElement`. The keyboard model, roving highlight, disabled-item guard and content listeners
// come from the shared `menu-tree.ts`; this element owns its trigger wiring.
//
// Light-DOM contract (attribute names differ from `<sb-menu>` so one page can host both):
//
// ```html
// <sb-context-menu>
//   <div data-context-menu-trigger>Right-click this row</div>
//   <div data-context-menu-content>
//     <button data-context-menu-item>Rename</button>
//     <button data-context-menu-item>Duplicate</button>
//     <button data-context-menu-item aria-disabled="true">Archive (unavailable)</button>
//   </div>
// </sb-context-menu>
// ```
//
// Submenus. An item owns the `[data-context-menu-content]` that is its next element sibling, to any
// depth; one wrapper around the two gets `role="none"` unless it has a role. Keys, pointer and RTL are
// those of `sb-menubar` (`menu-tree.ts`).
//
// ```html
// <button data-context-menu-item>Share</button>
// <div data-context-menu-content><button data-context-menu-item>Email</button></div>
// ```
//
// Pointer and touch access. The trigger is announced as a button, so a click on it opens the menu too
// (a second click closes it). Touch has no right-click, and iOS Safari sends no `contextmenu` on a
// long press, so a touch or pen contact held for `LONG_PRESS_MS` without moving more than
// `LONG_PRESS_SLOP_PX` opens it at the contact point; the click that follows that press is swallowed.
//
// From code. `show(point?)` opens at a viewport point, else at the trigger's box; `close()` dismisses.
//
// Keyboard access. Right-click, the ContextMenu key and Shift+F10 all open the menu. `onContextMenu`
// must tolerate being called while open (close, then reopen at the new reference), because browsers
// also synthesize `contextmenu` for those keys; `onTriggerKeydown` is still required.
//
// Anchoring. Position only through `AnchorController`: the right-click path anchors to a floating-ui
// virtual element at the pointer (`pointerReference(x, y, trigger)`), the keyboard paths to the
// trigger's own box.
//
// Trigger focusability. `connectedCallback` adds `tabindex="0"` only when the trigger's `.tabIndex`
// is `< 0`. `aria-haspopup`/`aria-expanded` go on that same element, never a wrapper.
//
// Menu name. The trigger is an area whose text can be a whole row or card, so the menu takes only the
// trigger's own `aria-label` or `aria-labelledby`. Without one the author names the content with
// `aria-label` or `aria-labelledby`.
//
// Disabled items use `aria-disabled`, never `disabled`, enforced by `menu-tree.ts`.
// No live region: moving focus into the menu is the announcement.
import { AnchorController, type Placement, type VirtualElement } from '../anchor-controller.js';
import { defineElement, tag as resolveTag } from '../define-element.js';
import { HTMLElementBase } from '../html-element-base.js';
import type { Dispose } from '../signals.js';
import { MenuTree } from './menu-tree.js';
import {
  initPopoverContent,
  listenOutsidePointer,
  nameFromOwner,
  setPopoverVisible,
} from './popover-visibility.js';

/** How long a touch or pen contact must be held on the trigger to open the menu. */
const LONG_PRESS_MS = 500;
/** How far (CSS px) the contact may move during that time and still count as a long press. */
const LONG_PRESS_SLOP_PX = 10;
/** Controls inside the trigger that keep their own click and press (a row with a button in it). */
const NESTED_CONTROL = 'a[href], button, input, select, textarea, summary, [role="button"]';

/** A floating-ui virtual element pinned at a fixed viewport point: the right-click anchor. `x`/`y`
 * are `MouseEvent.clientX`/`clientY` (already viewport-relative, matching `AnchorController`'s default
 * `strategy: 'fixed'`). `contextElement` (the real trigger, when known) is passed through so floating-ui
 * can resolve the correct document/frame context for a virtual reference, as floating-ui's
 * virtual-element docs recommend; it is optional and harmless to omit when no trigger is available. */
function pointerReference(x: number, y: number, contextElement?: Element): VirtualElement {
  const rect = { bottom: y, height: 0, left: x, right: x, top: y, width: 0, x, y };
  return contextElement
    ? { contextElement, getBoundingClientRect: () => rect }
    : { getBoundingClientRect: () => rect };
}

/**
 * Headless right-click menu element. Design rationale (anchoring, keyboard access, disabled items):
 * packages/view/DESIGN.md; light-DOM contract example: the module header. An item owns the
 * `[data-context-menu-content]` that is its next element sibling as a submenu, to any depth. An
 * `<sb-menu>` inside a popup is not supported: use a submenu. Development builds warn about it
 * (SB404).
 *
 * {@link show} and {@link close} open and dismiss it from code. Focus returns to this element's
 * `[data-context-menu-trigger]`, never to whatever control called them.
 */
export class ContextMenuElement extends HTMLElementBase {
  private trigger: HTMLElement | null = null;
  private content: HTMLElement | null = null;
  private open = false;
  private disposeOutside: Dispose | null = null;
  private tree: MenuTree | null = null;
  private placement: Placement = 'bottom-start';
  // Set immediately before a right-click-invoked open, cleared (null) before a keyboard-invoked one.
  // The anchor's `reference` below reads it to pick pointer-point vs. trigger-box anchoring for this
  // open. See the module header's "Anchoring" section.
  private pointerRef: VirtualElement | null = null;
  // The touch or pen contact that may become a long press: its pointer and where it started.
  private press: { readonly id: number; readonly x: number; readonly y: number } | null = null;
  private pressTimer: ReturnType<typeof setTimeout> | undefined;
  // Set when a long press opened the menu, so the click that ends the same contact does not toggle it
  // shut again. Cleared by that click, or by the next `pointerdown`.
  private swallowClick = false;
  // The target of the last pointer press the outside-dismissal looked at while the menu was open. A
  // press on the trigger closes the menu on `pointerdown`, before the click it starts; the trigger's
  // own `pointerdown` handler reads this to know that click must not open the menu again.
  private outsidePress: Node | null = null;
  private pressClosedMenu = false;

  private readonly anchor = new AnchorController(null, {
    floating: () => this.content,
    placement: () => this.placement,
    reference: () => this.pointerRef ?? this.trigger,
  });

  public connectedCallback(): void {
    this.trigger = this.querySelector<HTMLElement>('[data-context-menu-trigger]');
    this.content = this.querySelector<HTMLElement>('[data-context-menu-content]');
    if (!this.trigger || !this.content) {
      return;
    }
    const placement = this.getAttribute('placement');
    if (placement) {
      this.placement = placement as Placement;
    }
    const id = initPopoverContent(this.content, 'sb-context-menu', { role: 'menu' });
    nameFromOwner(this.content, this.trigger);
    // Same reconnect resync as `MenuElement`: a disconnect while open (including a lit-html reorder,
    // which is a disconnect+reconnect) must not leave `open` stale `true` against the freshly-closed
    // DOM just re-initialized above.
    this.open = false;

    // The trigger is "the target area", not necessarily a native interactive element (a table row, a
    // card, a canvas): make it keyboard-reachable only if it is not already (see module header
    // "Trigger focusability").
    if (this.trigger.tabIndex < 0) {
      this.trigger.setAttribute('tabindex', '0');
    }
    // A role that supports `aria-haspopup`/`aria-expanded` is required. A bare `<div>` has the
    // implicit role `generic`, and neither `aria-expanded` nor `aria-haspopup` is a global ARIA
    // attribute, so neither is permitted there: axe reports `aria-allowed-attr` (impact critical,
    // "ARIA attribute is not allowed: aria-expanded=true"), and to a screen reader the state is
    // invalid markup to be ignored.
    //
    // `button` is the right role, not merely the one that satisfies the linter: this element is an
    // affordance whose purpose is "activate me and a menu appears", which is what `button` +
    // `aria-haspopup="menu"` means. It is the same pairing `MenuElement`'s real `<button>` trigger
    // uses, and the APG Menu Button pattern this primitive follows.
    //
    // Applied only when the trigger has no role of its own, so a caller who supplies a real
    // `<button>` (implicit role `button`) or picks another supporting role keeps it; the same
    // "don't clobber what the caller chose" posture as the `tabindex` line above.
    //
    // Taking the `button` role means honoring button semantics, so Enter/Space open the menu too (see
    // `onTriggerKeydown`). Shift+F10 / the ContextMenu key are real but obscure; Enter/Space is what a
    // keyboard user will try first on something announced as a button.
    if (!this.trigger.hasAttribute('role') && this.trigger.tagName !== 'BUTTON') {
      this.trigger.setAttribute('role', 'button');
    }
    this.trigger.setAttribute('aria-haspopup', 'menu');
    this.trigger.setAttribute('aria-controls', id);
    this.trigger.setAttribute('aria-expanded', 'false');

    this.trigger.addEventListener('contextmenu', this.onContextMenu);
    this.trigger.addEventListener('keydown', this.onTriggerKeydown);
    this.trigger.addEventListener('click', this.onTriggerClick);
    this.trigger.addEventListener('pointerdown', this.onPointerDown);
    this.trigger.addEventListener('pointermove', this.onPointerMove);
    this.trigger.addEventListener('pointerup', this.cancelPress);
    this.trigger.addEventListener('pointercancel', this.cancelPress);
    this.tree?.dispose();
    this.tree = new MenuTree({
      close: (restoreFocus) => this.close(restoreFocus),
      contentSelector: '[data-context-menu-content]',
      focusRoot: () => this.trigger?.focus(),
      host: this,
      idPrefix: 'sb-context-menu-content',
      itemSelector: '[data-context-menu-item]',
      root: this.content,
    });
  }

  public disconnectedCallback(): void {
    this.trigger?.removeEventListener('contextmenu', this.onContextMenu);
    this.trigger?.removeEventListener('keydown', this.onTriggerKeydown);
    this.trigger?.removeEventListener('click', this.onTriggerClick);
    this.trigger?.removeEventListener('pointerdown', this.onPointerDown);
    this.trigger?.removeEventListener('pointermove', this.onPointerMove);
    this.trigger?.removeEventListener('pointerup', this.cancelPress);
    this.trigger?.removeEventListener('pointercancel', this.cancelPress);
    this.cancelPress();
    this.swallowClick = false;
    this.tree?.dispose();
    this.tree = null;
    this.disposeOutside?.();
    this.disposeOutside = null;
    this.anchor.stop();
  }

  /**
   * Open the menu and focus its first item, at `point` (viewport coordinates, as `clientX`/`clientY`)
   * or else against the trigger's box. An open menu is repositioned. A later close returns focus to
   * this element's trigger, whichever control called `show()`. A no-op when the element is
   * disconnected or lacks its trigger or content.
   */
  public show(point?: { x: number; y: number }): void {
    const { content, trigger } = this;
    if (!this.isConnected || !content || !trigger) return;
    this.close(false);
    this.pointerRef = point ? pointerReference(point.x, point.y, trigger) : null;
    this.openMenu(0);
  }

  // Suppress the native context menu only on this trigger (never document-wide: a right-click
  // anywhere else on the page must keep behaving natively). Re-invokable while already open: closes
  // the current menu first, so a second right-click repositions rather than leaving a stale menu open
  // at the old coordinates underneath a duplicate anchor subscription.
  private readonly onContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
    if (this.open) this.close(false);
    this.pointerRef = pointerReference(event.clientX, event.clientY, this.trigger ?? undefined);
    this.openMenu(0);
  };

  // A click on the trigger opens the menu. A pointer press on the trigger while the menu is open
  // already closed it on `pointerdown` (the outside-press dismissal), so that click is swallowed: the
  // trigger toggles. A click with no pointer press (`detail` 0: assistive technology, `click()`) on an
  // open menu closes it. Anchored at the pointer for a real click, at the trigger's box for a click with no position (a
  // synthetic `click()`, or assistive technology). Ctrl+click is the macOS right-click, which also
  // sends `contextmenu`; a click on a control nested in the trigger belongs to that control.
  private readonly onTriggerClick = (event: MouseEvent): void => {
    const swallow = this.swallowClick || (event.detail > 0 && this.pressClosedMenu);
    this.swallowClick = false;
    this.pressClosedMenu = false;
    if (swallow) return;
    if (event.ctrlKey || this.isNestedControl(event.target)) return;
    if (this.open) {
      this.close(true);
      return;
    }
    this.pointerRef =
      event.detail > 0
        ? pointerReference(event.clientX, event.clientY, this.trigger ?? undefined)
        : null;
    this.openMenu(0);
  };

  private isNestedControl(target: EventTarget | null): boolean {
    const control = (target as Element | null)?.closest?.(NESTED_CONTROL);
    return Boolean(control && control !== this.trigger && this.trigger?.contains(control));
  }

  // Long press, touch and pen only: a held mouse button is not a context-menu gesture.
  private readonly onPointerDown = (event: PointerEvent): void => {
    this.swallowClick = false;
    this.pressClosedMenu =
      this.outsidePress !== null && Boolean(this.trigger?.contains(this.outsidePress));
    this.outsidePress = null;
    this.cancelPress();
    if (event.pointerType !== 'touch' && event.pointerType !== 'pen') return;
    if (!event.isPrimary || event.button !== 0 || this.isNestedControl(event.target)) return;
    this.press = { id: event.pointerId, x: event.clientX, y: event.clientY };
    this.pressTimer = setTimeout(this.onLongPress, LONG_PRESS_MS);
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    const { press } = this;
    if (!press || event.pointerId !== press.id) return;
    if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > LONG_PRESS_SLOP_PX) {
      this.cancelPress();
    }
  };

  private readonly cancelPress = (): void => {
    clearTimeout(this.pressTimer);
    this.pressTimer = undefined;
    this.press = null;
  };

  private readonly onLongPress = (): void => {
    const { press } = this;
    this.cancelPress();
    if (!press) return;
    this.swallowClick = true;
    if (this.open) this.close(false);
    this.pointerRef = pointerReference(press.x, press.y, this.trigger ?? undefined);
    this.openMenu(0);
  };

  // The keyboard equivalents (module header "Keyboard access"). Anchors to the trigger's own box
  // (`pointerRef = null`) since no key press carries a pointer position.
  private readonly onTriggerKeydown = (event: KeyboardEvent): void => {
    // The two platform context-menu affordances: the dedicated ContextMenu key (Windows/Linux) and
    // Shift+F10 (near-universal). Plain F10 must not open: it is the browser's own menu-bar key.
    const isContextMenuKey = event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey);
    // Enter/Space, because the trigger takes `role="button"` (see `connectedCallback`) and a control
    // announced as a button must behave like one. Right-click alone is a WCAG 2.1.1 keyboard failure,
    // and while Shift+F10 and the ContextMenu key are the correct platform gestures, they are obscure
    // and absent from most laptop keyboards; Enter/Space is what a keyboard user tries first.
    // `event.key === ' '` is the space bar; guard modifiers so Shift+Enter etc. stay untouched.
    const isButtonActivation =
      (event.key === 'Enter' || event.key === ' ') &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey;
    // Enter/Space only mean "the trigger was activated" when the trigger itself is the target. A
    // keydown bubbling up from an `<input>`/`<button>` nested in the trigger belongs to that control
    // (typing a space, activating the button) and must not be swallowed or open the menu.
    // The ContextMenu key / Shift+F10 stay valid from any focused descendant.
    if (isButtonActivation && event.target !== this.trigger) return;
    if (!isContextMenuKey && !isButtonActivation) return;
    // preventDefault matters for Space (page scroll) and Enter (implicit form submission if the
    // trigger ever sits inside a form).
    event.preventDefault();
    if (this.open) this.close(false);
    // No pointer position on any keyboard path: anchor on the trigger's own box.
    this.pointerRef = null;
    this.openMenu(0);
  };

  private openMenu(focusIndex: number): void {
    const { content, trigger } = this;
    if (!content || !trigger || this.open) return;
    this.open = true;
    nameFromOwner(content, trigger);
    trigger.setAttribute('aria-expanded', 'true');
    setPopoverVisible(content, true);
    this.anchor.start();
    this.disposeOutside ??= listenOutsidePointer(
      (target) => {
        this.outsidePress = target;
        return content.contains(target);
      },
      () => this.close(false)
    );
    this.tree?.openRoot(focusIndex);
  }

  /**
   * Dismiss the menu; a no-op when it is closed. `restoreFocus` (default `true`) moves focus to this
   * element's trigger, whichever control opened the menu. Pass `false` when the user is already
   * elsewhere, as an outside press does.
   */
  public close(restoreFocus = true): void {
    const { content, trigger } = this;
    if (!content || !trigger || !this.open) return;
    this.open = false;
    this.tree?.closeFrom(0);
    trigger.setAttribute('aria-expanded', 'false');
    setPopoverVisible(content, false);
    this.anchor.stop();
    this.disposeOutside?.();
    this.disposeOutside = null;
    this.pointerRef = null;
    if (restoreFocus) trigger.focus();
  }
}

/** StateBloom's default tag for the context-menu primitive (the `sb-*` prefix, ADR-0006 G4). */
export const CONTEXT_MENU_DEFAULT_TAG = 'sb-context-menu';

/**
 * Register {@link ContextMenuElement} under `tag` (default {@link CONTEXT_MENU_DEFAULT_TAG}).
 * Caller-invoked and tree-shake-safe (never a module-load side-effect, which would leave elements
 * un-upgraded when the module is tree-shaken), guarded + idempotent via `defineElement`, like
 * `defineMenu`/`defineCommand`.
 */
export function defineContextMenu(tag: `${string}-${string}` = resolveTag('context-menu')): void {
  defineElement(tag, ContextMenuElement);
}

// The default-prefix tag (see `accordion.ts`).
declare global {
  interface HTMLElementTagNameMap {
    'sb-context-menu': ContextMenuElement;
  }
}
