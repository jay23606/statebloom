// Skeleton primitive. A stateless lit-html template function (D2, §3):
// `skeleton(opts) => TemplateResult`. A decorative placeholder shape for content still loading; the
// three `shape`s cover the silhouettes a loading list/card/avatar typically needs. No domain
// concepts, no `data-*` state (ADR-0008: purely decorative).
import { html, nothing, type TemplateResult } from '@statebloom/view/view';
import { cn } from './cn.js';

/** Shape axis: the three placeholder silhouettes a loading list/card/avatar needs. Named `shape`,
 * not `variant`: `variant` is the naming spine's visual weight (`primary`/`outline`/`ghost`/`subtle`),
 * and a skeleton has one weight and three outlines. */
export type SkeletonShape = 'text' | 'block' | 'circle';

/** Options for `skeleton()`. */
export interface SkeletonOptions {
  /**
   * Escape-hatch extra classes, merged last through `cn`; once `@statebloom/ui/merge` is loaded, a
   * conflicting utility beats the primitive's own (§9). Use this to override the default
   * width/height (e.g. `class: 'h-6 w-1/2'`).
   */
  readonly class?: string;
  /** The silhouette; default `'text'`. */
  readonly shape?: SkeletonShape;
  /** Passthrough to `data-testid`, the codebase-wide E2E/unit selector hook. */
  readonly testId?: string;
}

// `motion-reduce:animate-none`, as on `progress()`'s indeterminate bar: the placeholder stays a
// still muted shape when the user asks for reduced motion. Unlike a spinner, a still skeleton does
// not read as "hung", because it is a stand-in for content, not a progress signal.
const skeletonBase = 'animate-pulse motion-reduce:animate-none bg-surface-muted';

const skeletonShapes: Record<SkeletonShape, string> = {
  text: 'h-4 w-full rounded-control',
  block: 'h-24 w-full rounded-surface',
  circle: 'h-10 w-10 rounded-full',
};

/** Compose the resolved class string for a skeleton (exported for callers and tests). */
export function skeletonClass(options: SkeletonOptions = {}): string {
  const { shape = 'text', class: extra } = options;
  return cn(skeletonBase, skeletonShapes[shape], extra);
}

/**
 * The generic Skeleton primitive. Always `aria-hidden`: it is a decorative stand-in, never the
 * accessible loading announcement (pair it with a `spinner()` or a `role="status"` live region when one
 * is needed):
 *
 * ```ts
 * skeleton();                        // one text line
 * skeleton({ shape: 'circle' });     // an avatar placeholder
 * skeleton({ shape: 'block', class: 'h-40' }); // a card placeholder
 * ```
 */
export function skeleton(options: SkeletonOptions = {}): TemplateResult {
  const { testId } = options;
  return html`<div
    class=${skeletonClass(options)}
    aria-hidden="true"
    data-testid=${testId ?? nothing}
  ></div>`;
}
