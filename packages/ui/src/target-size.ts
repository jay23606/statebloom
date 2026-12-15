// WCAG 2.2 SC 2.5.8 "Target Size (Minimum)": the 24×24 CSS-px pointer-target floor, expressed once
// as a density-independent class fragment.
//
// Why this exists
// ---------------
// The density axis re-points one token (`--spacing`: 0.25rem → 0.2rem under
// `:root[data-density='compact']`). Tailwind v4 emits every spacing-derived utility as
// `calc(var(--spacing) * N)`, including control heights (`h-6`, `h-7`), paddings (`p-1.5`), and icon
// box sizes (`size-4`), so the whole UI rescales by 0.8× from that single override. That is the point
// of the axis, and it is also why a control sized at or near 24px in `comfortable` silently falls
// through the SC 2.5.8 floor in `compact`: `h-6` = 24px becomes 19.2px, `h-7` = 28px becomes 22.4px,
// and `p-1.5` around a `size-4` icon (28px) becomes 22.4px. The rendered density-axis gate measures
// these sizes.
//
// Why a literal `px` floor and not a larger `min-h-*` spacing step
// ----------------------------------------------------------------
// Bumping `h-6` to `h-7`, or `h-7` to `min-h-8`, buys compact headroom by also enlarging
// `comfortable` (24 → 28, 28 → 32): a visible change to the density every user sees by default, to
// solve a problem that only exists in the other one. It also leaves the class of bug open: the next
// ratio change to `--spacing` reopens it, because the floor is still denominated in the token that
// moves.
//
// 24 CSS px is a constant fixed by the specification, not a spacing decision, so it is denominated
// in `px` and does not take part in the density rescale. Pairing it with the existing `h-*` keeps
// `comfortable` unchanged (the `h-*` value is already ≥ 24px there, so `min-height` is inert) while
// putting a hard stop under `compact`. The same principle appears on `date-picker.ts`'s
// `entryTriggerBase`: a floor rather than a fixed size can only help.
//
// Why block and inline are separate exports
// -----------------------------------------
// They are not interchangeable, and applying both by reflex is a bug. A flex item's default
// `min-width: auto` resolves to its content-based minimum size; an explicit `min-width` replaces that
// automatic content floor, which can let a text-bearing control squeeze below its own label instead
// of holding it. So the inline floor is for controls whose inline size is at risk and whose content
// is a single icon glyph (square icon-only shells: `p-1.5`/`h-7 w-7`), never for text buttons, whose
// measured inline size clears 24px through padding and label alone.
export const TARGET_SIZE_MIN_BLOCK_CLASS = 'min-h-[24px]';
/** Inline-axis counterpart of `TARGET_SIZE_MIN_BLOCK_CLASS`. */
export const TARGET_SIZE_MIN_INLINE_CLASS = 'min-w-[24px]';

/** Both axes, for square, icon-only pointer targets. See the inline/block note in this file's header. */
export const TARGET_SIZE_MIN_CLASS = `${TARGET_SIZE_MIN_BLOCK_CLASS} ${TARGET_SIZE_MIN_INLINE_CLASS}`;
