// Opt-in DOM shims — `@statebloom/testing/setup`. Three app-agnostic polyfills designed for DOM
// test environments, each idempotent and guarded so calling `installDomShims()` more than once, or
// an environment that already implements one of these natively (e.g. happy-dom, unlike jsdom), is
// always a safe no-op.
//
// Two consumption shapes (safe together — installDomShims() is idempotent):
//   1. `import { installDomShims } from '@statebloom/testing/setup'; installDomShims();`
//   2. Bare-import this module (`@statebloom/testing/setup`) in Vitest's `setupFiles` — the module's own
//      top-level side effect installs everything once, with no explicit call needed.
//
// Environment limitations (see the package README for the full section): none of these reproduce
// real browser layout/focus/top-layer behavior — they exist only to stop otherwise-unrelated tests
// from crashing on APIs jsdom (in particular) doesn't implement at all.

/**
 * ResizeObserver — some DOM test environments (notably jsdom) omit it entirely. A no-op stub: enough
 * for a component under test that merely instantiates/observes/disconnects one without asserting on
 * actual resize callbacks (that needs a real layout engine, which neither jsdom nor happy-dom have).
 */
function installResizeObserverStub(): void {
  if (globalThis.ResizeObserver !== undefined) return; // already provided — don't clobber
  class ResizeObserverStub {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = ResizeObserverStub;
}

/**
 * `HTMLElement.prototype.isContentEditable` — jsdom does not compute this from the `contenteditable`
 * attribute the way a real browser does. Derives it from attribute presence/value instead.
 */
function installIsContentEditableShim(): void {
  if (typeof HTMLElement === 'undefined') return; // no DOM at all in this environment
  if (Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'isContentEditable')) return; // already provided
  Object.defineProperty(HTMLElement.prototype, 'isContentEditable', {
    get(this: HTMLElement) {
      // HTML's enumerated values are ASCII case-insensitive: "", "true" and "plaintext-only" edit.
      const attr = this.getAttribute('contenteditable')?.toLowerCase();
      return attr === 'true' || attr === '' || attr === 'plaintext-only';
    },
    configurable: true,
  });
}

/**
 * `HTMLDialogElement.prototype.showModal`/`close` — jsdom does not implement the `<dialog>` API. A
 * minimal open-attribute-toggling stand-in: enough to test open/close state transitions, not real
 * modal focus-trapping/top-layer behavior (a real browser only — see the README).
 */
function installDialogShim(): void {
  if (typeof HTMLDialogElement === 'undefined') return; // environment has no <dialog> constructor at all
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement): void {
      this.setAttribute('open', '');
    };
  }
  if (!HTMLDialogElement.prototype.close) {
    HTMLDialogElement.prototype.close = function (this: HTMLDialogElement): void {
      // Like a browser, a dialog that is not open does nothing — no `close` event.
      if (!this.hasAttribute('open')) return;
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
  }
}

/**
 * Install every shim above. Idempotent: safe to call any number of times, from any number of setup
 * files — each individual shim is independently guarded and a no-op in a non-DOM environment.
 */
export function installDomShims(): void {
  installResizeObserverStub();
  installIsContentEditableShim();
  installDialogShim();
}

// Bare-import side effect (consumption shape 2 above): importing this module for its side effect
// alone installs every shim once.
installDomShims();
