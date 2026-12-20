// The single import site for `@floating-ui/dom` in the codebase. Every floating primitive (tooltip,
// menu, combobox, popover) anchors its floating element through this controller, so no primitive
// imports floating-ui directly. When CSS Anchor Positioning is available across the supported
// browsers (notably Firefox), the replacement happens inside this file and no primitive changes.
//
// It is a `ReactiveController` per ADR-0006 (member names match Lit's for structural interop): attach
// it to a `ReactiveControllerHost` and its `hostDisconnected` releases the positioning
// subscription. It also works standalone (pass `host: null`) for the plain behavioral custom
// elements (PopoverElement/TooltipElement/MenuElement) that are not themselves hosts; those call
// `stop()` from their own `disconnectedCallback`. Either way, one place owns the floating-ui
// lifecycle.
//
// Why floating-ui rather than an owned engine or anchor-positioning-first: collision-aware
// anchoring (flip/shift/scroll-reposition) is a long tail of edge cases that differentiates
// nothing, and anchor-positioning-first would ship broken popovers to Firefox users.

import {
  autoUpdate,
  computePosition,
  flip,
  offset,
  shift,
  type Placement,
  type VirtualElement,
} from '@floating-ui/dom';
import type { ReactiveController, ReactiveControllerHost } from './reactive-controller.js';

// Re-exported so consumers name placements (`'bottom-start'`, `'top'`, …) without importing
// floating-ui themselves: the single-import-site rule applies to the type surface too.
export type { Placement } from '@floating-ui/dom';

// Re-exported for the same reason as `Placement` above. A context-menu-shaped primitive anchors to
// pointer coordinates, not a trigger element, and floating-ui's idiom for that is a "virtual
// element": a plain object exposing `getBoundingClientRect()` (see
// https://floating-ui.com/docs/virtual-elements). `reference` below accepts one; element callers
// (tooltip/menu/combobox/select/date-picker) pass an `HTMLElement | null`, a subtype of the union,
// and nothing in this file branches on which kind it got. See `overlays/context-menu-element.ts`'s
// module header for the reference-selection reasoning (pointer point vs. trigger box) and why it
// uses AnchorController rather than a hand-rolled `position:fixed` (§5b forbids the latter).
export type { VirtualElement } from '@floating-ui/dom';

/** Either a real element or floating-ui's virtual-element shape (see the `VirtualElement` re-export
 * above). `computePosition`/`autoUpdate` accept `Element | VirtualElement` natively; this alias
 * names the union once for {@link AnchorControllerOptions.reference} and `#reposition`. */
type AnchorReference = HTMLElement | VirtualElement;

/**
 * The two floating-ui functions the controller depends on, behind an interface so tests can inject a
 * deterministic fake (happy-dom/jsdom have no layout engine, so the real `computePosition` returns
 * zeroes and `autoUpdate`'s scroll/resize observation cannot be exercised). Production always uses the
 * real functions (the module-level {@link defaultAnchorEngine}); this is a test seam and never a
 * public strategy option, because floating-ui is meant to stay an implementation detail of this
 * file.
 */
export interface AnchorEngine {
  autoUpdate: typeof autoUpdate;
  computePosition: typeof computePosition;
}

/** The real engine: the only place floating-ui's `computePosition`/`autoUpdate` are referenced. */
export const defaultAnchorEngine: AnchorEngine = { autoUpdate, computePosition };

/** Construction options for {@link AnchorController}. */
export interface AnchorControllerOptions {
  /** Test seam: inject a deterministic engine. Defaults to the real floating-ui functions. */
  engine?: AnchorEngine;
  /** The element being positioned (e.g. the popover/menu/tooltip content). */
  floating: () => HTMLElement | null;
  /** Main-axis gap between reference and floating element, in px. Default `4`. */
  offset?: number;
  /** Viewport padding kept clear by `flip`/`shift`, in px. Default `8`. */
  padding?: number;
  /** Preferred side/alignment; flip may move it to the opposite side on collision. Default `bottom`.
   * A getter is allowed for a primitive whose alignment is only known after connect (e.g. read from
   * an attribute) or changes over its lifetime. */
  placement?: Placement | (() => Placement);
  /** The anchor the floating element is positioned against: an `HTMLElement` (e.g. the trigger
   * button), or a floating-ui {@link VirtualElement} for a pointer-anchored caller such as the
   * context menu. */
  reference: () => AnchorReference | null;
  /** CSS positioning strategy applied to the floating element. Default `fixed`, which escapes
   * clipping ancestors. */
  strategy?: 'absolute' | 'fixed';
}

/**
 * Anchors a floating element to a reference with collision-aware positioning: `flip` moves it to
 * the opposite side when it would overflow the viewport, `shift` slides it along the cross-axis to
 * stay in view, and `autoUpdate` re-runs the computation on scroll, resize, and layout shifts, so
 * the floating element tracks its anchor.
 *
 * Lifecycle: `start()` when the floating element becomes visible, `stop()` when it hides.
 * Idempotent:
 * `start()` tears down any prior subscription first, and `stop()` is safe to call when inactive. When
 * attached to a host, `hostDisconnected` also calls `stop()` so a teardown while open cannot leak
 * the
 * scroll/resize listeners `autoUpdate` installs.
 */
export class AnchorController implements ReactiveController {
  #cleanup: (() => void) | null = null;

  constructor(
    host: ReactiveControllerHost | null,
    private readonly options: AnchorControllerOptions
  ) {
    host?.addController(this);
  }

  hostDisconnected(): void {
    this.stop();
  }

  /** True while an `autoUpdate` subscription is live (the floating element is being tracked). */
  get active(): boolean {
    return this.#cleanup !== null;
  }

  /**
   * Begin tracking: position the floating element now and on every subsequent scroll/resize/layout
   * shift. Any prior subscription is stopped first; if either element is absent, nothing new
   * starts.
   */
  start(): void {
    const reference = this.options.reference();
    const floating = this.options.floating();
    this.stop();
    if (!reference || !floating) return;
    const engine = this.options.engine ?? defaultAnchorEngine;
    this.#cleanup = engine.autoUpdate(reference, floating, () => {
      void this.#reposition(reference, floating, engine);
    });
  }

  /** Stop tracking and remove the scroll/resize listeners. Idempotent. */
  stop(): void {
    this.#cleanup?.();
    this.#cleanup = null;
  }

  async #reposition(
    reference: AnchorReference,
    floating: HTMLElement,
    engine: AnchorEngine
  ): Promise<void> {
    const strategy = this.options.strategy ?? 'fixed';
    const preferred =
      typeof this.options.placement === 'function'
        ? this.options.placement()
        : (this.options.placement ?? 'bottom');
    const { x, y, placement } = await engine.computePosition(reference, floating, {
      middleware: [
        offset(this.options.offset ?? 4),
        flip({ padding: this.options.padding ?? 8 }),
        shift({ padding: this.options.padding ?? 8 }),
      ],
      placement: preferred,
      strategy,
    });
    // A repositioned computation can land after `stop()` (computePosition is async); don't write
    // stale coordinates onto an element that has since been hidden/detached.
    if (!this.#cleanup) return;
    floating.style.position = strategy;
    floating.style.left = `${x}px`;
    floating.style.top = `${y}px`;
    // UA `[popover]` styles set `inset: 0`; a leftover right/bottom would over-constrain left/top
    // under dir=rtl.
    floating.style.right = 'auto';
    floating.style.bottom = 'auto';
    floating.style.margin = '0';
    // A positioned surface is `position: fixed` (or absolute), so a print would repeat it on every
    // page and cover content. Transient anchored surfaces (popover, menu, tooltip, select and
    // combobox listboxes) are hidden in print through the Tailwind `print:` variant rather than a
    // new public name. `classList.add` is idempotent, and like the inline coordinates above it is
    // never removed.
    floating.classList.add('print:hidden');
    // Expose the resolved side so consumers can style directional affordances (e.g. a tooltip arrow)
    // off `[data-placement^='top']`: the ADR-0008 styling hook, with appearance owned by the
    // consumer.
    floating.setAttribute('data-placement', placement);
  }
}
