// Dev-only Vite plugin enabling state-preserving, custom-element-aware HMR for `defineView`
// components. `import.meta.hot.accept` is per-module and must live in the consumer module (the one
// calling `defineView`), never inside `@statebloom/view` — so this plugin injects that wiring into
// every `src/**` module that calls `defineView`.
//
// This is a versioned, `tsc`-built package, part of this package's own typecheck/build, and is
// consumed by both `create-statebloom`'s scaffold (`vite.config.ts` imports
// `statebloomDefineViewHmr` from `@statebloom/vite-hmr`) and any existing Vite app that installs it
// directly (see the package README's "Installing in an existing Vite app" section).
//
// `apply: 'serve'` means the plugin runs only in the dev server. A production `vite build` never
// injects anything, so the built bundle contains no HMR/`import.meta.hot`/install-hook code — the
// state-preserving path is a dev convenience with zero production footprint (matching the runtime's
// own tree-shaking guarantee for the hook it installs). The proof is twofold: this file's `apply`
// field (asserted directly in `vite-statebloom-hmr.test.ts`) and a production-build grep for the marker
// string in `scripts/create-statebloom-smoke.mjs`'s scaffolded-project build step.
import type { Plugin } from 'vite';
import { assertRuntimeCompatibility } from './runtime-compatibility.js';

// Two named runtime helpers the injected code references — imported under reserved `__statebloom*` aliases
// so they never collide with anything the authored module already imports from `@statebloom/view`.
const INSTALL_MARKER = '__statebloomInstallHmr';
const HEADER =
  `import { installDefineViewHotReload as ${INSTALL_MARKER}, ` +
  `acceptDefineViewHotReload as __statebloomAcceptHmr } from '@statebloom/view';\n` +
  // Runs before the module body's `defineView(...)` calls (ESM imports hoist above it), so the runtime
  // hook is installed in time for the first definition to register and its instances to track.
  `${INSTALL_MARKER}();\n`;
const FOOTER =
  // Self-accepting handler: Vite re-evaluates this module on edit (re-running `defineView`, which
  // applies the in-place swap through the installed hook); `__statebloomAcceptHmr` then triggers the
  // documented full-reload fallback for an incompatible edit. The literal `import.meta.hot.accept()`
  // is load-bearing: Vite's import analysis only marks a module as an HMR boundary when it
  // statically sees a direct `import.meta.hot.accept(` call — passing `import.meta.hot` to a helper
  // alone leaves the module non-accepting and every edit degrades to a full page reload.
  `\nif (import.meta.hot) { import.meta.hot.accept(); __statebloomAcceptHmr(import.meta.hot); }\n`;

// A `defineView(` call at column 0 (optionally `export default`/`const x =`) runs when the module is
// evaluated, so re-evaluating the module is the hot swap and the module can be its own HMR boundary.
// An indented call lives inside a factory function (`export function defineX() { return defineView(…) }`):
// re-evaluating the module only redefines the factory, never calls it, so a self-accepting boundary
// there would silently keep the old template. Such modules get no footer; the update propagates to the
// importer that calls the factory, which must accept it. The scaffold avoids factories for that reason.
const TOP_LEVEL_DEFINE_VIEW =
  /^(?:export\s+default\s+|(?:export\s+)?(?:const|let|var)\s+[\w$]+(?:\s*:[^=\n]+)?\s*=\s*)?defineView\s*(?:<[\s\S]*?>\s*)?\(/m;

// A `defineView(` call, with or without explicit type arguments (`defineView<State>(…)`).
const DEFINE_VIEW_CALL = /\bdefineView\s*[<(]/;

/** A JS/TS module id (query stripped) that Vite would run through this transform: a source module
 * under a `src/` directory, never `node_modules` or a workspace package's built `dist/`. */
function isTransformableModule(id: string): boolean {
  const withoutQuery = (id.split('?')[0] ?? id).replaceAll('\\', '/');
  return (
    /\.[cm]?[jt]sx?$/.test(withoutQuery) &&
    withoutQuery.includes('/src/') &&
    !withoutQuery.includes('/node_modules/')
  );
}

/**
 * The pure transform (string → string) at the plugin's heart, factored out so it is unit-testable
 * without booting Vite. Returns the wrapped source for a module that calls `defineView`, or `null` to
 * leave the module untouched (not a JS/TS module under a `src/` directory, in `node_modules`, does not call `defineView`, or is
 * already wrapped — the marker guard keeps the transform idempotent). The accept footer is added only
 * when `defineView(` is called at module top level (see `TOP_LEVEL_DEFINE_VIEW`). Stateless per call — safe to
 * invoke repeatedly across many distinct modules within the same plugin instance/build (see the
 * "multiple component modules" coverage in `vite-statebloom-hmr.test.ts`).
 */
export function injectDefineViewHmr(code: string, id: string): string | null {
  if (!isTransformableModule(id)) return null;
  if (!DEFINE_VIEW_CALL.test(code)) return null;
  if (code.includes(INSTALL_MARKER)) return null; // already injected — do not double-wrap
  return `${HEADER}${code}${TOP_LEVEL_DEFINE_VIEW.test(code) ? FOOTER : ''}`;
}

/**
 * Enable state-preserving `defineView` HMR in the dev server. Wired into `vite.config.ts`'s
 * `plugins: [...]` — by default in the `create-statebloom` scaffold, or directly in an existing Vite
 * app (see the package README). Supported edits (template, event handlers, controllers,
 * state-derivation) update in place with component-local state preserved; a change to a component's
 * declared `props`/`properties` keys falls back to a full page reload. See `@statebloom/view`'s
 * `define-view-hmr.ts` and the package README for the exact contract.
 *
 * On dev-server startup, `configResolved` resolves the consuming project's actually-installed
 * `@statebloom/view` and throws an actionable diagnostic if it is missing or version-incompatible
 * before any module transform runs, so detection does not wait for the first hot edit.
 */
export function statebloomDefineViewHmr(): Plugin {
  return {
    name: 'statebloom-defineview-hmr',
    apply: 'serve',
    enforce: 'post',
    configResolved(config) {
      assertRuntimeCompatibility(config.root);
    },
    transform(code, id) {
      const injected = injectDefineViewHmr(code, id);
      if (injected === null) return null;
      // A dev-only line-shift of two prepended lines; Vite regenerates a fallback map for the served
      // module. Precise mapping is unnecessary for this dev-convenience transform.
      return { code: injected, map: null };
    },
  };
}
