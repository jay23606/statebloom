// Drawer/Sheet primitive: a modal panel that slides in from a viewport edge,
// `drawer(options) => DrawerHandle`. It follows `dialog.ts` (the open/update/destroy seam,
// `dialogBody()`, the `tag` rule) and adds an edge placement and a direction-aware enter/exit
// animation; `@statebloom/view`'s `OverlayElement` owns the modal contract. Design reasoning:
// packages/ui/DESIGN.md, "drawer.ts".
//
// Rules:
//   - Anchor naming: `placement` is logical, `'inline-start' | 'inline-end' | 'block-end'`, never
//     left/right/bottom. The resting position mirrors through logical insets; `'block-end'` is the
//     physical bottom, and there is no `'block-start'`.
//   - The slide is a physical `translateX()`, so `drawerEnterKeyframes()` reads
//     `resolveTextDirection(element)`. Enter and exit keyframes both come from
//     `drawerSlideTransforms()`, so their mirroring cannot drift apart. Keep that decision a pure,
//     exported function: jsdom cannot run the animation.
//   - One primitive with a `placement` axis, not a Drawer/Sheet split. Gestures or snap points would
//     be new options here, not a second primitive.
//   - `size` reuses `OverlaySize`'s steps: a width cap on the inline axis, a height cap combined with
//     the viewport limit on the block axis. Only the edge away from the viewport is rounded.
//   - Motion: enter and exit both run through `AnimationController`, never a CSS transition or a
//     `matchMedia` branch; the engine handles reduced motion. Exit runs in
//     `OverlayConfiguration.beforeClose`, so the dialog stays open, painted and focus-trapped until
//     the slide ends. `AnimatePresenceController` is not used (see `playExitAnimation()`). A native
//     close the drawer did not start (`<form method="dialog">`, script calling `dialog.close()`)
//     skips the exit slide and calls `onClose` at once: the surface is already hidden.
//   - No `transform` outlives a slide. Motion leaves the last keyframe on the `<dialog>` as an inline
//     `transform`, even a resting `translateX(0)`, and a transformed element is the containing
//     block of its `position: fixed` descendants, so fixed content in an open drawer would sit
//     against the drawer, not the viewport. Each slide therefore ends by dropping the property
//     through the CSSOM (never a `style` attribute); the resting position is the untransformed one.
//   - Tag ownership and body shape are `dialog.ts`'s: `DrawerOptions extends DialogOptions` with a
//     required `placement`.
//   - No tone axis, no `h-*` on a text-bearing node, no `aria-live`.
//
// Imports the root barrel, not `/view`: `AnimationController` and the `motion` type
// `DOMKeyframesDefinition` are not exported from `/view`. See scripts/check-ui-runtime-entry.ts.
import {
  AnimationController,
  render,
  resolveTextDirection,
  tag as resolveTag,
  type DOMKeyframesDefinition,
  type TextDirection,
} from '@statebloom/view';
import {
  defineOverlay,
  type OverlayConfiguration,
  type OverlayElement,
} from '@statebloom/view/overlays';
import { dialogBody, type DialogOptions } from './dialog.js';

/** Edge to slide in from. See packages/ui/DESIGN.md, "drawer.ts", for why this is
 * writing-direction-relative rather than physical `left`/`right`. */
export type DrawerPlacement = 'block-end' | 'inline-end' | 'inline-start';

/** Options for `drawer()`. */
export interface DrawerOptions extends DialogOptions {
  /**
   * Edge to slide in from. Required, with no default, so every call site states the anchor
   * explicitly rather than inheriting an arbitrary "most common" choice: a navigation drawer, a
   * filter panel, and a mobile action sheet have different natural anchors, and picking one as a
   * silent default would be an opinion the consumer did not ask for (§"compatibility" tenet).
   *
   * `'inline-start'`/`'inline-end'` mirror under `dir="rtl"`; `'block-end'` anchors to the physical
   * bottom edge and does not depend on direction. Rationale: packages/ui/DESIGN.md.
   */
  readonly placement: DrawerPlacement;
}

/**
 * Imperative handle over an open drawer, structurally identical to `dialog.ts`'s `DialogHandle` (same
 * reasoning: not a reuse of the app's `OverlayHandle`, but compatible with it).
 */
export interface DrawerHandle {
  /** Close the drawer, restore focus, cancel any in-flight enter or exit animation, and remove the
   * element. Does not fire `onClose` of its own accord. Idempotent. Called during an exit animation
   * it removes the node immediately rather than waiting for the slide: a caller tearing down
   * explicitly wants the drawer gone now, and the cancelled animation's `finished` still resolves so
   * nothing hangs. One exception: when an Escape/backdrop/close-button dismissal has already started
   * the exit, `OverlayElement` still calls `onClose` once its `beforeClose` hook settles, even after
   * `destroy()` (see the `beforeClose` note in `overlay-element.ts`), so keep `onClose` idempotent. */
  destroy: () => void;
  /** Merge new options and re-render in place (does not reopen an already-open drawer, and does not
   * replay the enter animation). */
  update: (partial: Partial<DrawerOptions>) => void;
}

const OFFSCREEN = '100%';

/**
 * The two ends of a drawer's slide, for one placement in one writing direction: `offscreen` is the
 * parked position beyond the anchored edge, `resting` the in-view position. Enter reads them one way,
 * exit the other, which makes "the exit is the mirror of the enter" a structural property of this
 * module rather than two hand-written switches that can drift apart.
 *
 * `block-end` never depends on direction; only the inline axis is direction-sensitive
 * (design_system_authoring.md §5j rule 4). `inline-start`/`inline-end` invert under `'rtl'` because the
 * visual edge they resolve to swaps. The per-axis `resting` value is spelled `translateY(0)` on the
 * block axis and `translateX(0)` on the inline axis (rather than one shared identity transform) because
 * a keyframe list that switches axis mid-animation is not the same declaration to the engine.
 */
function drawerSlideTransforms(
  placement: DrawerPlacement,
  direction: TextDirection
): { offscreen: string; resting: string } {
  switch (placement) {
    case 'block-end':
      return { offscreen: `translateY(${OFFSCREEN})`, resting: 'translateY(0)' };
    case 'inline-start':
      return direction === 'rtl'
        ? { offscreen: `translateX(${OFFSCREEN})`, resting: 'translateX(0)' }
        : { offscreen: `translateX(-${OFFSCREEN})`, resting: 'translateX(0)' };
    case 'inline-end':
      return direction === 'rtl'
        ? { offscreen: `translateX(-${OFFSCREEN})`, resting: 'translateX(0)' }
        : { offscreen: `translateX(${OFFSCREEN})`, resting: 'translateX(0)' };
  }
}

/**
 * Pure placement+direction → enter keyframes (exported for `drawer.a11y.test.ts`'s RTL mirroring proof;
 * see the file header's anchor-naming note on why this is a pure, independently testable function
 * rather than inline logic: the animation engine is unobservable under jsdom, since jsdom implements
 * no WAAPI and `AnimationController`'s single guard short-circuits on that).
 *
 * `block-end` never depends on direction; only the inline axis is direction-sensitive
 * (design_system_authoring.md §5j rule 4). `inline-start`/`inline-end` invert under `'rtl'` because the
 * visual edge they resolve to swaps.
 */
export function drawerEnterKeyframes(
  placement: DrawerPlacement,
  direction: TextDirection
): DOMKeyframesDefinition {
  const { offscreen, resting } = drawerSlideTransforms(placement, direction);
  return { transform: [offscreen, resting] };
}

/**
 * Pure placement+direction → exit keyframes: {@link drawerEnterKeyframes} read backwards, by
 * construction. The drawer slides back out through the same edge it came in by, so the same RTL
 * mirroring holds without a second direction decision to keep in sync.
 *
 * It plays while `OverlayConfiguration.beforeClose` holds the `<dialog>` open and painted; without
 * that hook the surface would be `display: none` before any code here could run. Exported for the
 * same reason as its enter counterpart: the engine cannot be observed under jsdom, so the keyframe
 * decision is what unit tests can pin.
 */
export function drawerExitKeyframes(
  placement: DrawerPlacement,
  direction: TextDirection
): DOMKeyframesDefinition {
  const { offscreen, resting } = drawerSlideTransforms(placement, direction);
  return { transform: [resting, offscreen] };
}

// `OverlayConfiguration.content` is a `Node`, not a `TemplateResult`: the same idiom as `dialog.ts`'s
// `dialogContent()`, reusing the same `dialogBody()` (a `DrawerOptions` structurally satisfies
// `DialogOptions`, which is all `dialogBody()` reads). Rendered into one persistent `display: contents`
// container per open drawer so `update()` diffs in place and keeps a half-typed field's node, value
// and focus, instead of re-instantiating the template.
function drawerContent(options: DrawerOptions, container: HTMLElement): HTMLElement {
  render(dialogBody(options), container);
  return container;
}

// Conditional spreads (rather than `field: options.field`) because `exactOptionalPropertyTypes`
// distinguishes an absent optional field from one explicitly set to `undefined`, the same discipline
// `dialog.ts`'s `toOverlayConfiguration()` uses. `placement` is always present on `DrawerOptions` (it is
// required), so it is assigned directly, never conditionally.
//
// `beforeClose` is likewise always present: a drawer always opts into the exit seam, because sliding
// in and then vanishing instantly would be a defect. It is supplied by `openDrawer()` rather than
// derived from options, since it closes over the live element and the instance's
// `AnimationController`.
function toOverlayConfiguration(
  options: DrawerOptions,
  beforeClose: () => Promise<void>,
  container: HTMLElement
): OverlayConfiguration {
  return {
    beforeClose,
    content: drawerContent(options, container),
    onClose: options.onClose,
    placement: options.placement,
    title: options.title,
    ...(options.description === undefined ? {} : { description: options.description }),
    ...(options.dismissable === undefined ? {} : { dismissable: options.dismissable }),
    ...(options.size === undefined ? {} : { size: options.size }),
    ...(options.testId === undefined ? {} : { testId: options.testId }),
  };
}

// Runs one slide on `dialogEl` and, once it has finished, drops the inline `transform` it leaves
// behind (see the file header). The drop waits a frame because Motion writes that value twice: when
// the animation finishes and again from its own render step a moment later, so removing it any
// earlier is undone. It is skipped when another slide has started by then: an exit that interrupts an
// enter must keep its own transform. When the engine ran nothing (reduced motion, no WAAPI) nothing
// was written and nothing is scheduled. The returned promise is the animation's own `finished`, so
// the close that waits on an exit never waits on a frame, which a hidden tab does not deliver.
function slide(
  dialogEl: HTMLElement,
  controller: AnimationController,
  keyframes: DOMKeyframesDefinition
): Promise<void> {
  const { finished } = controller.animate(dialogEl, keyframes);
  if (controller.pending > 0) {
    void finished.then(() => {
      requestAnimationFrame(() => {
        if (controller.pending === 0) {
          dialogEl.style.removeProperty('transform');
        }
      });
    });
  }
  return finished;
}

// Plays the enter animation on the already-opened `<dialog>`. One `AnimationController` per drawer
// instance, `host: null` (this module has no `ReactiveControllerHost` of its own; it is an imperative
// factory, not a component), stopped explicitly from the handle's `destroy()` rather than any lifecycle
// callback. The same controller runs the exit (see `playExitAnimation`), so a close that interrupts an
// in-flight enter cancels it through one owned lifecycle instead of racing a second one.
function playEnterAnimation(
  element: OverlayElement,
  placement: DrawerPlacement,
  controller: AnimationController
): void {
  const dialogEl = element.querySelector('dialog');
  if (dialogEl) {
    const direction = resolveTextDirection(element);
    void slide(dialogEl, controller, drawerEnterKeyframes(placement, direction));
  }
}

// The exit animation, run through `OverlayConfiguration.beforeClose`, which holds the `<dialog>` open
// (and therefore painted, since its display utilities are `[open]`-gated) until this resolves. Same
// engine as the enter, so reduced motion / no-WAAPI is inherited from `AnimationController`'s single
// guard (design_system_authoring.md §5c) rather than re-decided here: under either, `finished` is an
// already-resolved handle, so the close still happens, just with no visible slide.
//
// Not `AnimatePresenceController.exit()`, even though this is the AnimatePresence-shaped half of §5c:
// that helper's contract is "animate, then remove the animated element". Here the animated element is
// the `<dialog>` inside the overlay, while the node that must eventually leave is the `<sb-overlay>`
// host, and removing it is the caller's `destroy()` (via `onClose`), which `OverlayElement`
// orchestrates. Delegating removal to that controller would tear the wrong node out from under the
// overlay shell mid-close. The ordering §5c cares about holds: animation completes, then the dialog
// closes, then `onClose` removes the node.
//
// `controller.stop()` first: if the enter animation is still in flight (a drawer dismissed while it is
// still sliding in), freeze it at its current position rather than letting two animations fight over the
// same `transform`.
function playExitAnimation(
  element: OverlayElement,
  placement: DrawerPlacement,
  controller: AnimationController
): Promise<void> {
  const dialogEl = element.querySelector('dialog');
  if (!dialogEl) {
    return Promise.resolve();
  }
  controller.stop();
  const direction = resolveTextDirection(element);
  return slide(dialogEl, controller, drawerExitKeyframes(placement, direction));
}

function openDrawer(options: DrawerOptions): DrawerHandle {
  const tag = options.tag ?? resolveTag('overlay');
  // Caller-invoked (never a module-load side effect), guarded and idempotent; see the file header.
  defineOverlay(tag);

  let current = options;
  const container = document.createElement('div');
  container.style.display = 'contents';
  const element = document.createElement(tag) as OverlayElement;
  document.body.append(element);
  // The controller is constructed before the configuration is assigned, because the `beforeClose` hook
  // handed to the element closes over it. `current.placement` is read at close time, so an
  // `update({ placement })` slides out through the edge the drawer is resting against.
  const animation = new AnimationController(null);
  const beforeClose = (): Promise<void> => playExitAnimation(element, current.placement, animation);
  element.configuration = toOverlayConfiguration(current, beforeClose, container);
  playEnterAnimation(element, current.placement, animation);

  let destroyed = false;
  return {
    destroy: (): void => {
      if (destroyed) {
        return;
      }
      destroyed = true;
      animation.stop();
      element.dispose();
      element.remove();
    },
    update: (partial: Partial<DrawerOptions>): void => {
      if (destroyed) {
        return;
      }
      current = { ...current, ...partial };
      element.configuration = toOverlayConfiguration(current, beforeClose, container);
    },
  };
}

/**
 * Open a slide-in drawer/sheet anchored to a viewport edge. Options-first (§3); returns a
 * {@link DrawerHandle}:
 *
 * ```ts
 * const handle = drawer({
 *   placement: 'inline-end',
 *   title: 'Filters',
 *   body: filterForm(),
 *   actions: [
 *     { label: 'Reset', variant: 'outline', onSelect: reset },
 *     { label: 'Apply', variant: 'primary', onSelect: () => { apply(); handle.destroy(); } },
 *   ],
 *   onClose: () => handle.destroy(),
 * });
 * ```
 *
 * See the file header for the anchor-naming (logical, not physical), sizing, rounding, and motion
 * decisions, and for why this is one primitive with a `placement` axis rather than a separate
 * Drawer/Sheet split.
 */
export function drawer(options: DrawerOptions): DrawerHandle {
  return openDrawer(options);
}
