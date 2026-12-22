# ADR-0006: Reactive Controller protocol + scoped custom-element registry (StateBloom view layer)

- Status: Draft (design study — gates Phase 2 of the OSS front-end strategy)
- Date: 2026-07-01
- Addresses gaps **G3** (reuse primitive) and **G4** (registration collision) of the OSS front-end
  strategy
- Related: the app-coupling inventory (the sizing exercise this builds on), the generic-core ESM
  packages (G5), the headless a11y primitive (G1/G2), and the side-effect-registration landmine
  (§"Migration note")
- Supersedes nothing; refines the §4 G3/G4 recommendations in
  the project's OSS frontend strategy with a concrete interface + a corrected G4 default.

> **Draft, not Accepted.** This is the design artifact for G3/G4. It commits the _shape_ of the
> Phase 2 view-authoring seam so the proofs of concept build against a fixed target; the actual
> refactor of `mount*` and the registry helper land as Phase 2 tasks, not here.

## Context

The OSS strategy (§4) names two view-layer gaps that block an embeddable library:

- **G3 — the reuse primitive is ad-hoc.** Reusable stateful behavior is delivered today as ~34
  `mount*(container, …args) => Dispose` functions with no shared signature, no named lifecycle, and
  no composition story. Each one imperatively creates its `app-*` element, wires subscriptions, and
  returns a teardown closure. The inventory confirms the pattern is real and load-bearing:
  `mountRoutedListController` already generalizes the sync-reader lifecycle across four list
  views with **zero domain coupling**: the extracted `ElectricReaderController` takes its scope signal and
  id extractor as constructor-injected parameters (`scope: Signal<S>` + `scopeId: (s: S) => string`)
  rather than importing the host app's `workspaceState` singleton — and `mountProjectionGrid` does the same for the store→virtual-list binding — but neither is expressed as
  a _named, documented, composable_ unit a contributor (or an external consumer) can discover and
  reuse.

- **G4 — global registration collides.** `customElements.define('sb-toaster', …)` writes to the one
  global `CustomElementRegistry`. An embeddable library cannot own global tag names: a host app that
  already defines `app-*`, or two StateBloom versions on one page, throw `NotSupportedError` on the second
  `define`. Mandatory to solve before anything ships as a dependency.

Two facts constrain the solution:

1. **We are not on LitElement.** The runtime is signals-first (`@statebloom/view`: `html`/`render`,
   `signal`/`computed`/`effect`), and elements are plain `HTMLElement` subclasses. Any protocol we
   adopt has to drive rendering through _our_ scheduling, not Lit's property-based `requestUpdate`.
2. **The v0.1 core is headless / light-DOM** (§5.1 verdict). Scoped registries — the canonical G4
   answer — are attached to a **shadow root**. Light-DOM + scoped registries is a contradiction, so
   G4's "recommended" option (scoped registries) cannot be the _default_ for a headless v0.1. This
   ADR corrects that.

The `mount*` façade itself is not the problem — it is a fine imperative entry point. The problem is
that it is _all there is_: there is no lifecycle object underneath it that behavior can be attached to
and composed.

## Decision

### 1. Adopt the Lit/SWC Reactive Controller protocol, structurally, over our own host

StateBloom adopts the **Reactive Controller** interface pair, using Lit's exact member names so
controllers are structurally interoperable with the Lit/SWC ecosystem (a Lit `ReactiveController`
works with our host, and ours works inside a `LitElement`), **without taking a LitElement runtime
dependency**:

```ts
// @statebloom/view — the protocol (names match Lit's for structural interop)
export interface ReactiveController {
  hostConnected?(): void; // host entered the document — acquire subscriptions/readers here
  hostDisconnected?(): void; // host left / torn down — release everything acquired above
  hostUpdate?(): void; // before the host renders — derive/prepare state
  hostUpdated?(): void; // after the host renders — measure DOM, focus, etc.
}

export interface ReactiveControllerHost {
  addController(controller: ReactiveController): void;
  removeController(controller: ReactiveController): void;
  /** Schedule a (coalesced) re-render of the host. The signals-driven analogue of Lit's requestUpdate. */
  requestUpdate(): void;
  /** Resolves after the next render flushes — for tests and post-update work. */
  readonly updateComplete: Promise<boolean>;
}
```

The **host** owns the render loop and the lifecycle edges; a **controller** owns one slice of
stateful behavior (a reader subscription, a focus trap, a roving-tabindex manager) and hooks into the
host via the four callbacks. `host.addController(c)` wires `c` into the host's lifecycle;
`c` calls `host.requestUpdate()` when its state changes. This is exactly the split G3 asks for:
_behavior composition_ becomes "attach N controllers to a host" instead of "hand-write the wiring in
each `mount*`."

Underneath, the host is a thin base — a plain `HTMLElement` (or a headless `MountHost` for
non-element mounts) that batches `requestUpdate()` into a single rAF flush via `@statebloom/view`'s
scheduler and fans the lifecycle edges out to its controllers on `connectedCallback` /
`disconnectedCallback`. No shadow DOM is required by the protocol itself.

**The `mount*` signature stays** as the imperative façade — `mount*(container) => Dispose` becomes a
five-line adapter that news up a host, `addController`s the relevant controllers, connects it, and
returns `() => host.disconnect()`. This keeps every existing call site working and makes the
migration incremental (controller-by-controller), not a big-bang rewrite.

### 2. G4 default is **configurable prefix + registration guard**; scoped registries are the opt-in shadow-DOM tier

> **Status: Accepted and implemented.** The registration-baseline decision below — `defineElement`
>
> - the `tag()`/`configureTagPrefix()` prefix resolver — shipped in `packages/view/src/define-element.ts`
>   (tests: `packages/view/src/define-element.test.ts`). `defineView` (`packages/view/src/define-view.ts`)
>   and every caller uses `defineElement` (`defineFormElement` was removed in #204). This acceptance is
>   scoped to §2 (the registration baseline) only — §1 (the Reactive Controller
>   protocol) and the rest of this ADR remain as their own top-of-document status indicates.

Because v0.1 is headless / light-DOM (constraint 2 above), the **baseline** registration strategy is
the fallback the strategy doc listed as "(B)", promoted here to the default:

- **A central `defineElement(localName, ctor, opts?)` helper** — generalizing the repo's existing
  `defineFormElement`/`if (!customElements.get(name))` guard into one authority. It is **idempotent**
  (re-defining the same `(name, ctor)` is a no-op) and **collision-aware** (a different ctor already
  holding the tag warns and no-ops rather than throwing `NotSupportedError`).
- **A configurable tag prefix.** Elements register under `<prefix>-<localName>`; the default prefix is
  `sb`, overridable once at bootstrap by the host app. Templates reference tags
  through a resolver (`tag('toaster')` → `'sb-toaster'`), never as bare string literals, so the
  prefix is a single source of truth and two versions can coexist under distinct prefixes.
- **Scoped custom-element registries** (open-wc `ScopedElementsMixin`, backed by the
  `@webcomponents/scoped-custom-element-registry` polyfill until the native
  `ShadowRoot`-scoped registry ships everywhere) are the **opt-in isolation tier** for the specific
  primitives that §5.1 already earmarks for shadow DOM (things that _must_ encapsulate) and for the
  strongest multi-version-coexistence guarantee. They are not the v0.1 default because they require a
  shadow root the headless core deliberately does not create.

This is the one place this ADR **diverges from §4/§5's G4 recommendation** (which named scoped
registries as "(A) recommended"): a headless light-DOM core cannot make scoped registries the default,
so prefix+guard is the baseline and scoped registries move to the encapsulated-primitive tier.

#### Addendum: the prefix is single-page-single-prefix, and the collision is a silent trap

Two points the baseline above leaves implicit are deliberate v0.1 scope decisions, recorded here so an embedder learns them up front rather than
discovering them the hard way. The full engineering reasoning lives in `define-element.ts`'s module
header; the decisions:

1. **Single-page-single-prefix is an accepted v0.1 limitation — a per-instance prefix is deferred, not
   built.** `configureTagPrefix` sets one process-/module-wide prefix; `createApp()` does **not** thread
   a per-instance prefix through `CreateAppOptions`, and this is correct for v0.1:
   - _Multi-instance, same version_ already works with no per-instance prefix. Two `createApp()` calls
     from the same bundle share one module copy, so they register with the **same constructor
     reference** — `defineElement`'s `existing === ctor` idempotent no-op path, no warning. They want
     the same tags (same components); distinct per-instance prefixes would be actively wrong.
   - _Multi-version coexistence_ is the real gap, and threading a prefix through `CreateAppOptions` does
     **not** close it. Two versions are almost always bundled separately, so each ships its **own copy**
     of `define-element.ts` with its own module-level `currentTagPrefix`; one bundle's
     `configureTagPrefix` cannot see the other's. The ability to give a second version a distinct prefix
     therefore already exists (call `configureTagPrefix` at that bundle's bootstrap) — a
     `CreateAppOptions` field adds no isolation power over it. Collisions vanish only if the two prefixes
     actually differ, which requires **out-of-band coordination between separately-authored bundles**
     that no local API can manufacture. The actual trap is that the default prefix (`sb`) is
     identical for everyone.
   - Because `tag()`/`configureTagPrefix()` have **zero production callers** today (the app hardcodes
     literal `app-*` names), making `tag()` resolve per-instance would mean threading a resolver through
     every template call site in the whole component tree — a large, speculative change against no
     consumer. This is the same scope discipline that deferred scoped registries above. Revisit when
     `tag()` gains a real caller to design against.
2. **The collision behavior is a silent correctness trap; embedders opt into fail-loud.**
   `defineElement` warns once and **keeps the first registration** on a different-constructor collision
   — it never throws. The second caller's component code never backs that tag, and there is no exception
   to catch, only a `console.warn` easy to miss in production. An embedder who wants fail-loud passes an
   `onCollision` that throws (supported escape hatch, covered by `define-element.test.ts`). See also the
   G4 entry in the project's OSS frontend strategy.

#### Addendum: the collision default is fail-loud in dev/test, fail-soft in production

The collision default matches the repo-wide per-row-validation posture (the host project's rules, and
`icon.ts`'s `isProductionEnvironment()` gate for unregistered icon names): **throw in dev/test,
warn-and-keep-first-registration in production**. `onCollision` remains the explicit override for
either extreme, in any environment.

**Why a dev throw is safe.** The risk to rule out is HMR: if the Vite dev server hot-swapped a
registered custom-element class in place, every edit of an element's file would re-evaluate its
module, produce a **new** class reference for the same component, and hit `defineElement`'s collision
path (`existing === ctor` is referential equality, and hot-swapped classes never satisfy it). In the host app
that does not happen: the host app configures no
custom-element-aware HMR, and no module in the host app or any `packages/*` uses
`import.meta.hot`/`import.meta.hot.accept`. With no `accept()` in the propagation chain, Vite falls
back to a **full page reload**; touching `CheckpointBadgeElement.ts` against a standalone dev server
logs `[vite] (client) page reload src/elements/views/CheckpointBadgeElement.ts`. A full reload creates
a brand-new realm with an empty `customElements` registry, so there is no cross-reload collision to
trip. The gate is a plain `NODE_ENV !== 'production'` check (mirroring `icon.ts`, which reads
`process.env.NODE_ENV` through an untyped `globalThis` cast rather than `import.meta.env`, for the
same cross-package and Vitest-testability reasons its own header documents), with no separate
dev/test distinction and no strict opt-in.

**What a dev/test collision means.** Because that path never re-triggers `defineElement` with a stale
class reference, every collision that reaches the default `onCollision` in dev/test is real: two
different components picked the same tag, the same module was loaded twice as two separate copies (the
multi-version case named in the previous addendum), or a test double-registers a tag. All three are
bugs worth surfacing immediately. `define-view.test.ts` (a second `defineView` call always builds a
**new** class, so a repeated call against the same tag is a genuine collision, not idempotency) and
`define-element.test.ts` holds the full dev-throw / prod-warn / `onCollision`-override matrix as the
source of truth for the default's shape. (`form-associated-element.test.ts` once asserted the throw
through `defineFormElement`'s delegation; that test was removed with `defineFormElement` in #204.)

**How `onCollision` composes with the default.** `onCollision` has the type
`(name: string, existingCtor: CustomElementConstructor) => void` and is called only on a genuine
collision (never for a not-yet-registered tag or a same-constructor no-op). When a caller does **not**
supply it, the fallback (`defaultOnCollision`) is environment-aware. An explicit `onCollision` —
whether it throws, warns, logs through a host's own telemetry, or silently swallows the collision —
overrides the default in **every** environment.

#### Addendum: the dev-only state-preserving HMR path does not trip the collision throw

The fail-loud-dev collision default holds because the host app full-page-reloads on any edit to a
registering module, so no everyday HMR case trips it. Scaffolded `create-statebloom` apps add
state-preserving, custom-element-aware HMR as an **opt-in** path, reconciled with that default
rather than weakening it. The host app wires no custom-element HMR, so it still full-reloads
and its collision default remains a true-collision detector.

The mechanism and the reconciliation:

- **An already-defined constructor cannot be replaced**, and `defineView` mints a new class per call —
  so a naive HMR re-execution WOULD hit `defineElement`'s dev throw. A hot update is not routed a
  hot update through `defineElement` at all. Instead, `defineView` holds a **mutable per-definition
  options reference** behind the stable, once-registered class; an HMR re-definition of the same tag
  swaps that reference and re-renders the definition's live instances **in place**, never
  re-registering the tag. The collision throw is therefore untouched — a genuine
  different-component tag collision (no HMR involved) still throws in dev exactly as before.
- **The routing between "collision" and "hot-swap" is an explicit dev-only opt-in.** The swap only
  happens when a runtime hook is installed (`installDefineViewHotReload`, wired by the create-statebloom
  Vite plugin, dev-only). With the hook absent — production, and the host app — a repeat
  `defineView(tag)` still reaches `defineElement` and still throws the default. So enabling HMR
  reinterprets a **same-tag re-definition** as a hot-swap rather than a collision; that is a
  deliberate, documented dev-only tradeoff, scoped to apps that turn HMR on.
- **Production is unchanged.** `defineView` and the element reach every swap step through one
  binding, `viewHotReload` in `define-view-element.ts`, which only a bare
  `process.env.NODE_ENV !== 'production'` branch assigns: the gate the package's other dev-only code
  uses. A production build folds that branch, so the swap steps, the `activeOptions` writer, the
  live-instance sets and the hook slot are dropped, installed hook or not, and `defineView`'s
  production registration behavior and bytes are unaffected by them.
  `define-view-hmr.prod-bundle.test.ts` pins this for esbuild and Vite production builds. The
  nullable hook alone cannot do it, because a bundler cannot prove that a `let` binding stays
  `null`.
- **Incompatible edits fall back to a full reload.** A change to a component's declared
  `props`/`properties` keys (whose accessors/observed-attributes are construction-fixed) cannot be
  swapped in place, so the path deliberately falls back to a **full page reload** — the exact behavior
  the host app takes on every edit, and which the opt-in path takes only when an in-place swap is genuinely impossible.

This addendum records the decision; it does not reopen §2's registration baseline or the collision
default, both of which stand.

## Worked examples — mapping existing `mount*` onto the protocol

### Example 1 — `mountRoutedListController` → `ElectricReaderController` (the reference case)

`mountRoutedListController` is already 90% a controller: its `RoutedListHost` exposes
`requestRender()` (≈ `requestUpdate()`) and `workspaceId()`, and its body _is_ the four lifecycle
edges written by hand — build readers when the scope id resolves (`hostConnected` +
scope-signal-driven rebuild), subscribe → render (`hostUpdate`), destroy readers + unsubscribe on
teardown (`hostDisconnected`). Formalizing it:

```ts
// The reader lifecycle, extracted verbatim from mountRoutedListController, as a reusable controller.
// The scope signal and its id extractor are constructor-injected, not imported — the class
// itself has no idea `workspaceState` exists. Every production call site (mountRoutedListController,
// mountRoutedGridController, mountPortfolioView) passes the host app's `workspaceState` +
// `(s) => s.workspace?.id ?? ''` at the call site; the controller only knows `Signal<S>` + `scopeId`.
class ElectricReaderController<B, S> implements ReactiveController {
  private bundle: B | null = null;
  private unsubs: Dispose[] = [];
  private readerScopeId = '';

  constructor(
    private host: ReactiveControllerHost,
    private view: { build(scopeId: string): B; readers(b: B): ElectricReader<unknown>[] },
    private scope: Signal<S>,
    private scopeId: (scope: S) => string
  ) {
    host.addController(this);
  }

  hostConnected() {
    // subscribe to the injected scope signal; rebuild + requestUpdate on change (the f569b0c0 fix)
    this.unsubs.push(subscribeSignal(this.scope, () => this.rebuild()));
    this.rebuild();
  }

  hostDisconnected() {
    for (const off of this.unsubs) off();
    if (this.bundle) for (const r of this.view.readers(this.bundle)) r.destroy();
    this.bundle = null;
  }

  private rebuild() {
    const id = this.scopeId(this.scope.peek());
    if (id === this.readerScopeId) return;
    this.readerScopeId = id;
    /* teardown old readers, build new bundle, subscribe each to host.requestUpdate() */
    this.host.requestUpdate();
  }

  get rows(): B | null {
    return this.bundle;
  }
}
```

The list view becomes: a host element whose `render()` reads `controller.rows`, plus
`new ElectricReaderController(this, view, workspaceState, (s) => s.workspace?.id ?? '')` in its
constructor. The scope-async-rebuild bug the current comment documents (passes unit, fails
fresh-stack E2E) is solved **once, in the controller**, and every consumer inherits the fix —
which is the whole G3 argument.

`ProjectContextReaderController` — the `projectContextState`-scoped sibling class used by the
project-surface views (`mountProjectDashboard`, `mountProjectTasks`, `mountProjectPlan`) — had the
same class of coupling: it imported `projectContextState` directly rather than taking it as an
injected scope. It was deliberately kept as a separate class rather than folded into
`ElectricReaderController` (see its file header), so it is not covered by the injected scope above. Applying the same
injected-scope treatment to it is a natural follow-up.

### Example 2 — `mountToaster` → `ToastController` (the trivial case)

The simplest `mount*` shows the protocol scales down without ceremony:

```ts
class ToastController implements ReactiveController {
  private off: Dispose | null = null;
  private toasts: ToastMessage[] = [];
  constructor(private host: ReactiveControllerHost) {
    host.addController(this);
  }
  hostConnected() {
    this.off = subscribeToasts((t) => {
      this.toasts = t;
      this.host.requestUpdate();
    });
  }
  hostDisconnected() {
    this.off?.();
    this.off = null;
  }
}
```

`mountToaster()` stays a one-liner façade: create a host, `new ToastController(host)`, append, return
`() => host.remove()`. Subscribe-in-connected / unsubscribe-in-disconnected is the entire behavior —
no hand-wired teardown closure to get wrong.

## Migration note — the side-effect-registration landmine

`customElements.define(…)` runs as a **module side-effect**. Bundlers (esbuild/Rollup/Vite)
tree-shake modules whose exports are unused, and drop bare imports they judge side-effect-free. In
practice an element imported `import type`-only, or whose bare
side-effect import was pruned, **never registered** — the element silently failed to upgrade,
_passed unit tests_ (jsdom registers on direct import), and _failed real bundled E2E_. The host app works
around it with bare side-effect imports (`import '../elements/overlays/ToasterElement'`), the eager
barrel (`features/main-eager.ts`), and the `defineFormElement` guard.

For an OSS library this is **worse**, because the consumer owns the bundler config, not us. Two
consequences for the Phase 2/G5 packaging:

1. **Prefer explicit, reachable registration over module side-effects.** When registration happens in
   an explicit `register()` call, or lazily inside a controller's `hostConnected`, it is _reachable
   code_ a bundler cannot tree-shake — not a droppable side-effect. This is a concrete design argument
   for the controller protocol over bare-`define()`-at-module-load, and it aligns with SWC's
   per-component `…/sp-*.js` register entry points (G5).
2. **Mark `sideEffects` honestly per package.** Each element package's registering entry point must be
   listed in `package.json#sideEffects` so a consumer's bundler preserves it; the pure controller/host
   modules stay `sideEffects: false` for tree-shaking. The `defineElement` guard (Decision §2) carries
   forward unchanged — it is the idempotency that makes both eager barrels and lazy `register()` calls
   safe to call more than once.

Net migration path: `defineFormElement` → generalized `defineElement` (guard preserved); bare
side-effect import + eager barrel → explicit `register()` entry points as packages split (G5); hosts
resolve tags through the prefix resolver instead of hardcoded `app-*` literals.

## Consequences

Positive:

- G3 gets a named, documented, composable unit (`ReactiveController`) with two worked reference
  implementations already present in-tree — `mountRoutedListController` and `mountToaster` are the
  proof, not hypotheticals.
- Structural Lit-name compatibility buys ecosystem interop (Lit controllers, `@lit-labs/ssr` later)
  with **zero LitElement runtime dependency** — consistent with the "platform + tiny reactive core"
  North Star.
- The `mount*` façade and every call site survive; migration is controller-by-controller and
  reversible.
- G4 has a light-DOM-compatible default (prefix+guard) that ships in v0.1, with a real isolation tier
  (scoped registries) reserved for the shadow-DOM primitives that actually need it.
- The registration design neutralizes the side-effect-registration landmine for external consumers.

Tradeoffs:

- Prefix+guard gives **weaker** isolation than scoped registries: two versions coexist only if they
  choose distinct prefixes (cooperative), and a host that squats a prefixed tag still wins. True
  hostile-coexistence needs the shadow-DOM scoped-registry tier — deferred with §5.1's shadow-DOM
  primitives, not solved in v0.1.
- Adopting Lit's interface names invites the assumption that we _are_ Lit; docs must state the
  structural-only relationship explicitly.
- The `updateComplete`/scheduler host base is new surface area to build and test before the first
  controller can migrate.

## Rejected alternatives

- **G3(B): formalize `mount*`'s signature without a lifecycle protocol.** Rejected: standardizing the
  argument shape does nothing for _behavior composition_ — the actual gap. You still hand-wire
  subscription lifecycles in every function, which is the exact class of bug (`mountRoutedListController`'s
  workspace-async rebuild) the protocol eliminates once.
- **Adopt LitElement wholesale.** Rejected: pulls in a second reactivity system alongside our signals,
  contradicts the tiny-reactive-core thesis, and forces shadow DOM / property-based updates we've
  deliberately avoided. Structural interface compatibility gets the ecosystem benefit without the
  dependency.
- **G4(A) scoped registries as the v0.1 default.** Rejected for v0.1: scoped registries require a
  shadow root, which the headless light-DOM verdict (§5.1) does not create. Kept as the opt-in tier for
  encapsulated primitives.
- **Keep global `app-*` registration, document the collision as a known limitation.** Rejected:
  disqualifies the library from embedding — the entire point of G4.
- **Registration via bare module side-effects (status quo).** Rejected for OSS packaging: the
  side-effect-registration landmine is a consumer-bundler hazard we cannot control; explicit `register()` entry
  points are the industry-proven (SWC) mitigation.
