// Skeleton primitive. A stateless lit-html template function (D2, §3):
// `skeleton(opts) => TemplateResult`. A decorative placeholder shape for content still loading; the
// three `variant`s cover the shapes a loading list/card/avatar typically needs. No domain concepts,
// no `data-*` state (ADR-0008: purely decorative).
import { html, nothing, type TemplateResult } from '@statebloom/view/view';
import { cn } from './cn.js';

/** Shape axis: the three placeholder silhouettes a loading list/card/avatar needs. */
export type SkeletonVariant = 'text' | 'block' | 'circle';

/** Options for `skeleton()`. */
export interface SkeletonOptions {
  /**
   * Escape-hatch extra classes, merged last through `cn`; once `@statebloom/ui/merge` is loaded, a
   * conflicting utility beats the primitive's own (§9). Use this to override the default
   * width/height (e.g. `class: 'h-6 w-1/2'`).
   */
  readonly class?: string;
  /** Passthrough to `data-testid`, the codebase-wide E2E/unit selector hook. */
  readonly testId?: string;
  readonly variant?: SkeletonVariant;
}

const skeletonBase = 'animate-pulse bg-surface-muted';

const skeletonVariants: Record<SkeletonVariant, string> = {
  text: 'h-4 w-full rounded-[var(--radius-md)]',
  block: 'h-24 w-full rounded-[var(--radius-lg)]',
  circle: 'h-10 w-10 rounded-full',
};

/** Compose the resolved class string for a skeleton (exported for callers and tests). */
export function skeletonClass(options: SkeletonOptions = {}): string {
  const { variant = 'text', class: extra } = options;
  return cn(skeletonBase, skeletonVariants[variant], extra);
}

/**
 * The generic Skeleton primitive. Always `aria-hidden`: it is a decorative stand-in, never the
 * accessible loading announcement (pair it with a `spinner()` or a `role="status"` live region when one
 * is needed):
 *
 * ```ts
 * skeleton();                        // one text line
 * skeleton({ variant: 'circle' });   // an avatar placeholder
 * skeleton({ variant: 'block', class: 'h-40' }); // a card placeholder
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
