// Package-local test setup for @statebloom/ui's a11y/unit suites.
//
// It provides only what the suites depend on and nothing from the app's `src/test/setup.ts` (MSW
// server, i18n bootstrap, app custom-element preloads): a generic styled primitive has no network,
// no i18n, and no app element, and the package stays free of the host app coupling.
//
//   • jest-dom matchers  — the suites assert with `toHaveAttribute`, `toBeChecked`, etc.
//   • jsdom polyfills    — jsdom omits `ResizeObserver` (slider track measurement), the
//                          `contenteditable`→`isContentEditable` reflection, and
//                          `HTMLDialogElement.showModal`/`close` (the date-picker popover). These
//                          match the app's setup so behavior is identical.
//   • lenient budget mode — as in the app suite: synthetic jsdom wall-clock timing has no relation
//                          to real paint, so any incidental `measureBudget` call stays non-throwing
//                          in the unit run (strict enforcement lives in the dev server / e2e).
//   • a fixture icon catalog — `avatar` and `date-picker` render `icon('User' | 'Calendar' |
//                          'ArrowLeft' | 'ArrowRight')` through `@statebloom/view`'s generic icon
//                          mechanism. A host registers its own catalog at boot; here a tiny
//                          fixture registers exactly the names those two factories reference so the
// a11y tests render an <svg> (in the real app, the host app's own catalog is
//                          registered by `src/ui/icon.ts` at module load; see its header).
// Registers jest-dom's matchers on vitest's `expect` and carries the `declare module 'vitest'` type
// augmentation (so `toHaveAttribute`, `toBeChecked`, … type-check): the one-import form the app's
// own setup uses.
import '@testing-library/jest-dom/vitest';
// `cn` is a plain join until the merge entry registers tailwind-merge; the suites assert the
// consumer-override-wins contract, so load it the way a host does at boot.
import './merge.js';
import { html, registerIcons } from '@statebloom/view';
import { setBudgetMode } from '@statebloom/view/latency-budget';

setBudgetMode('lenient');

// Minimal fixture catalog: only the icon names this package's own factories reference. The path data
// is a single placeholder stroke: the a11y suites assert the wrapper <svg>'s presence and ARIA state,
// never a specific glyph's geometry. `ArrowLeft`/`ArrowRight` are registered directional, as the
// date-picker's consumer contract requires of a host catalog (see `date-picker.ts`'s RTL note).
registerIcons({
  ArrowLeft: { directional: true, fragment: html`<path d="M15 18l-6-6 6-6" />` },
  ArrowRight: { directional: true, fragment: html`<path d="M9 18l6-6-6-6" />` },
  Calendar: html`<rect x="3" y="4" width="18" height="18" rx="2" />`,
  User: html`<circle cx="12" cy="8" r="4" />`,
});

if (typeof window !== 'undefined') {
  // Polyfill ResizeObserver: jsdom does not implement it.
  class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  (window as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver = ResizeObserver;

  // Polyfill isContentEditable: jsdom does not compute this from the contenteditable attribute.
  if (!Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'isContentEditable')) {
    Object.defineProperty(HTMLElement.prototype, 'isContentEditable', {
      get(this: HTMLElement) {
        const attr = this.getAttribute('contenteditable');
        return attr === 'true' || attr === '';
      },
      configurable: true,
    });
  }

  // Polyfill HTMLDialogElement: jsdom does not implement showModal/close.
  if (typeof HTMLDialogElement !== 'undefined') {
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
        this.setAttribute('open', '');
      };
    }
    if (!HTMLDialogElement.prototype.close) {
      HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
        this.removeAttribute('open');
        this.dispatchEvent(new Event('close'));
      };
    }
  }
}
