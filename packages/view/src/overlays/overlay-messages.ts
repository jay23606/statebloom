// The i18n seam shared by the overlay shells. {@link OverlayElement} and `ToasterElement` need a few
// aria-label strings and a re-render on locale switch, and a published library cannot depend on the
// host app's i18n. This uses the same pattern as the forms subpath
// (`configureDefaultFormMessages` / `refreshMountedForms`):
//
//   1. Message text: {@link OverlayMessages}, resolved through {@link resolveDefaultOverlayMessages}.
//      The built-in default returns English (the app's `en` copy in `i18n/en/ui.json` `common.*`
//      verbatim), or, when the host app has called {@link configureDefaultOverlayMessages} once at
// boot, whatever that provider returns. That is how the host app routes these aria-labels through
//      i18n without any element importing i18n. The provider is invoked fresh each time a message is
//      read, so it always reflects the current locale (like `configureTagPrefix` in
//      `define-element.ts` and `configureDefaultFormMessages` in the forms subpath).
//
//   2. Locale-change re-render: {@link refreshMountedOverlays}, a caller-invoked "re-render every
//      mounted overlay/toaster now" fan-out over a module-level registry of connected instances. The
// host wires it to its own locale-change signal once at boot (the host app:
//      `i18n.on('languageChanged', refreshMountedOverlays)`).
//
// One shared provider + one shared registry serve both elements (rather than a separate pair each):
// they carry the same cross-cutting concern (a few aria-label strings + re-render on locale change),
// so a single injection point the host wires once keeps the boot wiring symmetric with the forms
// subpath's single pair. An element with custom copy is free not to use this seam.

/**
 * The handful of human-readable aria-label strings the overlay shells need but must not source from
 * any particular i18n library. All are resolved strings (no interpolation). A host app's provider
 * (see {@link configureDefaultOverlayMessages}) is invoked fresh each time a message is read, so it
 * always reflects the current locale.
 */
export interface OverlayMessages {
  /** `<button>` aria-label on {@link OverlayElement}'s close control. */
  closeDialog: string;
  /** Per-toast dismiss `<button>` aria-label on the toaster. */
  dismiss: string;
  /** `role="region"` aria-label wrapping the toaster's notice stack. */
  notifications: string;
}

// The zero-config default: the host app's `en` copy (`i18n/en/ui.json` `common.*`) verbatim, so a
// consumer that never configures a provider gets working English text.
const ENGLISH_OVERLAY_MESSAGES: OverlayMessages = {
  closeDialog: 'Close dialog',
  dismiss: 'Dismiss',
  notifications: 'Notifications',
};

// Module-level source of truth for the messages the built-in default resolves to (like
// `define-element.ts`'s `currentTagPrefix` and the forms subpath's `defaultFormMessagesProvider`).
// `undefined` ⇒ the built-in English above.
let defaultOverlayMessagesProvider: (() => OverlayMessages) | undefined;

/**
 * Bootstrap-time override of the {@link OverlayMessages} the shells' aria-labels resolve to. The host
 * app calls this once, early (the host app routes it through i18n). Pass `undefined` to clear it (e.g. a
 * test restoring the built-in English default). Process-/module-wide, like `configureTagPrefix` and
 * `configureDefaultFormMessages`: all overlays/toasters sharing one loaded copy of this module share
 * one provider, which is what a single-locale-per-page app wants.
 */
export function configureDefaultOverlayMessages(
  provider: (() => OverlayMessages) | undefined
): void {
  defaultOverlayMessagesProvider = provider;
}

/** Resolve the current overlay aria-label strings: the host-configured provider if set, else the
 * built-in English default. */
export function resolveDefaultOverlayMessages(): OverlayMessages {
  return defaultOverlayMessagesProvider?.() ?? ENGLISH_OVERLAY_MESSAGES;
}

// Every connected overlay/toaster's re-render callback (added on connect, removed on disconnect).
// Storing the bound closure, not the instance, lets the module-level `refreshMountedOverlays` fan a
// re-render across all live instances without exposing a private method.
const mountedOverlayRenderers = new Set<() => void>();

/** Register `rerender` so {@link refreshMountedOverlays} re-runs it on a locale change. Call from an
 * element's `connectedCallback`; pair with {@link unregisterMountedOverlay} in `disconnectedCallback`. */
export function registerMountedOverlay(rerender: () => void): void {
  mountedOverlayRenderers.add(rerender);
}

/** Remove a previously-registered re-render callback (an element's `disconnectedCallback`). */
export function unregisterMountedOverlay(rerender: () => void): void {
  mountedOverlayRenderers.delete(rerender);
}

/**
 * Re-render every currently-mounted overlay shell ({@link OverlayElement} / toaster). The host app
 * wires this to its own locale-change signal (the host app: `i18n.on('languageChanged', refreshMountedOverlays)`)
 * so a language switch re-runs each mounted element's template, with no i18n dependency in this
 * package. An element not currently connected is not in the registry and is untouched.
 */
export function refreshMountedOverlays(): void {
  for (const rerender of mountedOverlayRenderers) {
    rerender();
  }
}
