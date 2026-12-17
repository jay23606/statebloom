// Spinner primitive. A stateless lit-html template function (D2, §3):
// `spinner(opts) => TemplateResult`. One visual language for loading indicators, carrying only the
// industry-norm `size` axis of the §1 naming spine and emitting `@theme`-bridged utilities. No domain
// concepts, no `data-*` state (ADR-0008: a spinner has no interactive state, only the native
// `role="status"` announcement it renders). The label is hidden text inside that node: a live region
// announces content, not an `aria-label` on an empty node.
//
// Not i18n-aware (same convention as button.ts's `ariaLabel`/icon.ts's `ariaLabel`): the primitive
// stays generic, so callers pass their own translated `label`; a plain "Loading" fallback covers
// call sites that have nothing more specific to say.
import { html, nothing, type TemplateResult, visuallyHiddenClass } from '@statebloom/view/view';
import { cn } from './cn.js';

/** One size scale everywhere (§1). */
export type SpinnerSize = 'sm' | 'md' | 'lg';

/** Options for `spinner()`. */
export interface SpinnerOptions {
  /**
   * Escape-hatch extra classes, merged last through `cn`; once `@statebloom/ui/merge` is loaded, a
   * conflicting utility beats the primitive's own (§9).
   */
  readonly class?: string;
  /** Text announced by the `role="status"` node, rendered inside it as visually hidden text. Defaults
   * to "Loading". */
  readonly label?: string;
  readonly size?: SpinnerSize;
  /** Passthrough to `data-testid`, the codebase-wide E2E/unit selector hook. */
  readonly testId?: string;
}

const spinnerBase =
  'inline-block animate-spin rounded-full border-2 border-accent-strong border-t-transparent';

const spinnerSizes: Record<SpinnerSize, string> = {
  sm: 'h-4 w-4',
  md: 'h-8 w-8',
  lg: 'h-12 w-12',
};

/** Compose the resolved class string for a spinner (exported for callers and tests). */
export function spinnerClass(options: SpinnerOptions = {}): string {
  const { size = 'md', class: extra } = options;
  return cn(spinnerBase, spinnerSizes[size], extra);
}

/**
 * The generic Spinner primitive:
 *
 * ```ts
 * spinner();                                          // 32px, hidden text "Loading"
 * spinner({ size: 'sm', label: i18n.t('common.loading') });
 * ```
 */
export function spinner(options: SpinnerOptions = {}): TemplateResult {
  const { label = 'Loading', testId } = options;
  return html`<div class=${spinnerClass(options)} role="status" data-testid=${testId ?? nothing}>
    <span class=${visuallyHiddenClass()}>${label}</span>
  </div>`;
}
