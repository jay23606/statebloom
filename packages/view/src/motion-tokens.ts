// The design-system motion tokens in the numeric form code needs. A leaf module with no imports, so
// a module that only needs the timing (the virtual list's re-rank slide, `@statebloom/ui`'s drawer
// slide, both run through native `Element.animate`) does not load `animation-controller.ts` and,
// through it, `motion`. `animation-controller.ts` re-exports these, so the root barrel's names are
// unchanged.
//
// Timing defaults match the design-system motion tokens (`--duration-fast: 120ms`,
// `--duration-base: 200ms`, `--duration-slow: 300ms`, `--ease-standard: cubic-bezier(0.4, 0, 0.2,
// 1)`) in the seconds/tuple form Motion One consumes. `@statebloom/view` cannot read a consumer's CSS
// custom properties at runtime, so the values are duplicated here as numbers on purpose: this layer
// follows the token scale rather than defining a competing one. The CSS tokens remain the source of
// truth for hand-written CSS; these are their programmatic counterparts.

/** `--duration-fast` (120ms) in seconds. */
export const MOTION_DURATION_FAST = 0.12;
/** `--duration-base` (200ms) in seconds; the default transition duration. */
export const MOTION_DURATION_BASE = 0.2;
/** `--duration-slow` (300ms) in seconds. */
export const MOTION_DURATION_SLOW = 0.3;
/** `--ease-standard` (`cubic-bezier(0.4, 0, 0.2, 1)`) as Motion One's bezier tuple. */
export const MOTION_EASE_STANDARD: readonly [number, number, number, number] = [0.4, 0, 0.2, 1];
