// Node-safe base for module-top-level `class X extends HTMLElementBase` declarations. A bare
// `class X extends HTMLElement` evaluates the `HTMLElement` identifier the moment its containing
// module is evaluated. In a DOM environment that is fine, but a Node-environment consumer that only
// imports the module (never instantiates the class) hits `ReferenceError: HTMLElement is not defined`
// at import time, before any guard in that consumer's own code gets a chance to run. Extending this
// instead defers that failure to actual instantiation (which requires a real DOM regardless), keeping
// every root-barrel export importable from Node. `scripts/statebloom-pack-check.mjs`'s
// closure-import smoke test imports this package's root export in plain Node to check that.
//
// Mirrors `packages/view/src/html-element-base.ts`. Duplicated rather than imported because
// `@statebloom/view` does not export `HTMLElementBase` from its public API (`index.ts`); it is an
// internal detail of that package, so `@statebloom/ui` keeps its own copy rather than reaching
// across the package boundary. `avatar.ts`/`slider.ts`/`tabs.ts`/`date-picker.ts` extend this; the
// form controls here extend `@statebloom/view`'s `FormAssociatedElement`, which routes through that
// package's own `HTMLElementBase`.
export const HTMLElementBase: typeof HTMLElement =
  typeof HTMLElement === 'undefined' ? (class {} as unknown as typeof HTMLElement) : HTMLElement;
