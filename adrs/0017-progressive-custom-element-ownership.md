# ADR-0017: Progressive custom-element ownership contract

- Status: Accepted
- Date: 2026-08-21
- Scope: one canonical, normative statement of which DOM regions StateBloom owns, when,
  across the four component-authoring profiles it already supports (three shipped, one architecturally
  available but unprecedented in-repo), replacing the distributed collection of implementation
  comments, rationale, migration pages, and tests an adopter would otherwise have to assemble by
  hand.
- Related: ADR-0006 (Reactive Controller protocol + registration — the mechanism profile 3 composes
  on), ADR-0010 (headless light-DOM verdict — why profile 4 is the exception, not the default),
  ADR-0012 (StateBloom scope freeze — this ADR documents existing behavior and adds no public surface,
  so it proceeds under the freeze per the host project's rules "correctness/composing an already-published
  primitive" carve-out), `guides/statebloom_runtime_authoring_contract.md` (the
  callback-props-vs-`CustomEvent` decision this ADR cites rather than restates), the
  `props`/`properties` channel split, the `inputs.content` capture-and-relocate mechanism, the
  React-interop POC (which this ADR's profile-1 example generalizes and whose scope it narrows), the
  real-browser suite that independently verifies every claim below this ADR marks happy-dom-unproven,
  and the React/Vue/Svelte/Solid/Angular conformance matrix (the one-writer rule is its normative
  target).
- Supersedes nothing. Does not reopen ADR-0006's protocol shape, ADR-0010's shadow-DOM-opt-in
  boundary, or the callback-vs-event scope.

> **One-line rule.** At any moment, exactly one party — StateBloom or the host — owns write access to
> a given DOM region; StateBloom states which region it owns per profile, and a host that writes into
> a region StateBloom owns is outside this contract, not merely unsupported.

## Context

StateBloom already has the mechanics for progressive custom-element adoption — `defineView` renders
light DOM and owns the subtree it produces; `inputs.content` does one-time capture-and-relocation of
declaratively-authored child nodes through `inputs.content`, preserving node identity rather than
cloning; the `props`/`properties` split separates reflected primitive `props` from rich property-only `properties` and preserves
assignments made before native upgrade; `MountHost`/the `ReactiveController` protocol (ADR-0006)
provide a lower-level behavior-composition path that never itself produces DOM; and the React-interop POC proves a
StateBloom element can live inside a React tree. None of this was recorded as one canonical contract:
it was distributed across `define-view.ts`'s comments, closed-issue rationale, migration pages, and
tests. Without it, an adopter or implementation agent can plausibly let both a host framework and
StateBloom mutate the same children/attributes, mistake `inputs.content` for a live `<slot>`, or
invent `MutationObserver`-driven child tracking that contradicts the one-time-snapshot design
`inputs.content` deliberately chose.

This ADR does not add a renderer, lifecycle, state channel, or component API. Every mechanism cited
below already ships; this document ratifies it as the normative contract and states its boundaries and
non-goals explicitly.

## Decision: four ownership profiles

A StateBloom component author picks exactly one of these. Mixing across profiles inside one component
(e.g. a `defineView` element whose `state()` also directly mutates DOM the template does not render)
is outside the contract this ADR grants — the guarantees below hold only when a profile is followed as
described.

### Profile 1 — Self-rendering view

`defineView` owns the entire DOM subtree produced by evaluating `template()` inside the custom-element
host it registers (`defineView` in `packages/view/src/define-view.ts`). The consumer owns the host element itself
(its tag, its declared `props`/`properties` inputs, and where it is placed in the document) — never
its rendered descendants.

**Minimal example** (StateBloom's actual shipped demonstration component,
`packages/create-statebloom/template/src/hello-counter.ts`, also the walkthrough on
[`getting-started.astro`](../site/src/pages/getting-started.astro)):

```ts
import { defineView, html, signal } from '@statebloom/view';

export const HELLO_COUNTER_TAG = 'sb-hello-counter';

export function defineHelloCounter(): void {
  defineView({
    tag: HELLO_COUNTER_TAG,
    state: () => ({ count: signal(0) }),
    template: ({ count }) => html`
      <button @click=${() => count.set(count() + 1)}>Clicked ${count()} times</button>
    `,
  });
}
```

**Ownership by lifecycle phase:**

- **Before registration:** no ownership yet — the tag is unregistered, an existing element with that
  tag name upgrades to `HTMLElement`/`HTMLUnknownElement` (see "No-JS / pre-upgrade behavior" below).
- **Upgrade / first connect (`connectedCallback` → `connectView`, `define-view-element.ts`):** `viewState` derives once
  (`deriveState`), the render effect installs (`installRenderEffect`), and `template()`'s output commits into the host element itself via the
  package's own batching `render()` (`packages/view/src/render.ts`) — never into a shadow root
  (ADR-0010's headless verdict).
- **After render:** every node inside the host that the last `template()` evaluation produced is
  StateBloom's; a host framework must not mutate it directly (see "What a host may safely rerender"
  below).
- **Disconnect (`disconnectedCallback` → `disconnectView`, `define-view-element.ts`):** the render
  effect disposes; disposers registered via `host.addDisposer` run exactly once, terminally,
  at the end of the microtask in which the element was disconnected — skipped if it was connected
  again by then, since a DOM move (re-parent, keyed reorder) is a disconnect immediately followed by a
  reconnect (`scheduleTerminalTeardown`). After that teardown a reconnect does **not** re-arm
  them (the "ownership interval" comment above `addViewDisposer`; pinned by
  `define-view-cleanup.test.ts`).
- **Reconnect:** `viewState` and the render effect are NOT rebuilt (`connectView` derives state only
  for an element whose `state()` has not yet returned, tracked apart from the value) — a
  reconnect resumes the same generation rather than starting a fresh one.
- **HMR (dev-only):** a hot-swapped generation tears down the old render effect and disposers
  exactly once and installs the new template/state without leaking the old generation
  (`define-view-cleanup.test.ts`, "an HMR rebuild tears down the old generation of disposers exactly
  once and does not leak the new one"); production behavior is untouched (the entire path is gated
  behind `hotReloadHook` in `define-view-hooks.ts`, which is `null` until a dev tool installs it).

### Profile 2 — Content-projecting view

A special case of profile 1: the element also accepts author/server-provided initial child nodes,
captured **exactly once** on the element's first real connect and made available as `inputs.content`
(`inputAccessors.content` in `define-view-inputs.ts`, filled by `captureContent` in
`define-view-element.ts`). Capture **moves** (not
clones) the nodes via `Array.from(el.childNodes)` and `el.replaceChildren()` — the original nodes,
their listeners, ARIA attributes, ids, and any already-upgraded custom-element descendants survive
completely intact. The consumer owns the initial markup up to the moment of capture; after that,
StateBloom owns the captured nodes and decides whether/where the template interpolates it.

**Minimal example:**

```ts
import { defineView, html, type Renderable } from '@statebloom/view';

defineView({
  tag: 'sb-user-card',
  state: () => ({}),
  template: (_state, { content }: { content: Renderable }) => html`
    <div class="card">${content}</div>
  `,
});
```

```html
<sb-user-card><button>Edit</button></sb-user-card>
```

**Ownership by lifecycle phase** (extends profile 1's phases with the capture-specific behavior):

- **Before registration / at first connect:** the light-DOM children belong to the consumer's
  document up until the capture guard (`if (this.capturedContent === undefined)`,
  `connectView` in `define-view-element.ts`) fires, which happens before `deriveState()`/the first
  render.
- **The exact one-time semantics:** capture is a **snapshot, not a binding**. A mutation to the
  element's own children _after_ first connect (`appendChild`, `innerHTML =`) is deliberately **not
  observed** — `inputs.content` stays the original nodes (`connectView`; proven by
  `define-view-content.test.ts`, "does not observe a child mutation after connect"). An element with
  no original children captures an empty array, which the renderer commits as nothing
  (`installInputAccessors` in `define-view-inputs.ts`; proven by `define-view-content.test.ts`,
  "renders empty content as nothing when there is no original content").
- **Reconnect:** capture does **not** re-run. Because the fragment's nodes, once placed by a template
  render, are literal descendants of the host, an ordinary reconnect moves the whole subtree —
  captured content included — as one unit, and the capture guard (`capturedContent === undefined`) is
  already false (`connectView`; proven by `define-view-content.test.ts`, "keeps the
  projected content across a disconnect/reconnect without re-capturing or duplicating it").
- **HMR:** the captured fragment lives on a per-instance field independent of the swapped
  generation's `activeOptions` — a hot-swapped template renders the SAME already-captured content, not
  an empty recapture, because by the time of a hot swap the light DOM has already been drained into
  rendered output (`connectView`, `registerHotControls`; proven by `define-view-content.test.ts`, "an HMR swap
  re-renders using the SAME already-captured content, without re-capturing").
- **Reserved name:** `content` may not also be declared as a `props`/`properties` key — doing so
  throws at definition time (`define-view-definition.ts`; proven by `define-view-content.test.ts`, "throws at definition time
  when a props key is "content"" and the matching `properties` case).
- **Composability with profile 1's reactive channel:** `inputs.content` composes with a reactive
  `properties`-typed `Renderable` in the same template (`define-view-content.test.ts`, "composes inputs.content with a rich Renderable property"), and a
  nested `defineView` element passed as projected content keeps rendering itself after relocation
  (`define-view-content.test.ts`, "preserves a nested StateBloom (defineView) element").

**If content must change after connect, this profile is the wrong tool.** Use a `properties` entry
typed `Renderable` instead (profile 1's reactive-input channel) — reactive, interpolated exactly like
`inputs.content`, but written from JS at any time. See
[`content-projection.astro`](../site/src/pages/content-projection.astro)'s worked example, which
this ADR treats as the canonical public explanation of the escape hatch, not a second copy of it.

### Profile 3 — Behavior enhancement / controller

A hand-authored DOM structure — an element the consumer, not StateBloom, constructs and owns — is
_enhanced_ through the `ReactiveController`/`MountHost` path (ADR-0006). StateBloom must not render or
relocate that structure; it only attaches behavior to it.

`MountHost` (`packages/view/src/reactive-controller.ts`) never creates or owns DOM — its
constructor takes only a caller-supplied `render: () => void` callback (line 150-159) and has no
DOM-producing code path anywhere in the file; it is purely a lifecycle/scheduling engine that fans
`hostConnected`/`hostUpdate`/`hostUpdated`/`hostDisconnected` out to attached controllers (`fanOut`,
line 224-240). A `ReactiveController` (the interface at line 40-49) is lifecycle hooks only — none of
its four callbacks constructs elements. This is the mechanism, not an incidental property: a
controller enhances DOM the caller already owns, full stop.

**Minimal example** (the shape `RovingTabindexController` composes into a `defineView` host's own
`state()` per profile 1's "self-attachment" note, the `state(props, host)` note in the `define-view.ts` header — the same composition
applies to a bare `MountHost` over hand-authored DOM):

```ts
import { RovingTabindexController } from '@statebloom/view';

const listbox = document.querySelector<HTMLElement>('#my-listbox')!; // consumer-authored, pre-existing DOM
const controller = new RovingTabindexController(
  { addController: (c) => c.hostConnected?.(), requestUpdate: () => {} } as never,
  {
    container: () => listbox,
    items: () => Array.from(listbox.querySelectorAll<HTMLElement>('[role="option"]')),
  }
);
// `listbox` and its children remain entirely the consumer's DOM; the controller only manages
// tabindex/focus behavior over nodes it never created and will never relocate or remove.
```

**Ownership by lifecycle phase:** determined entirely by whatever host object the caller supplies
(a hand-rolled class implementing `connectedCallback`/`disconnectedCallback` and calling
`addController`/`removeController`, or a `MountHost` instance the caller connects/disconnects
explicitly) — StateBloom's contribution is the four lifecycle callbacks and `requestUpdate`
scheduling, never DOM construction. `guides/one_spectrum_tutorial.md`'s "eject" stage
(lines 188-441) is a documented example of composing a controller this way, but note precisely: that
stage's `MemberPickerElement` still self-renders via its own `render(html\`...\`, this)`call — it is
profile 1 with manually-written lifecycle wiring instead of`defineView`'s generated wiring, not an
instance of profile 3. Profile 3 in this ADR's sense is narrower: DOM the controller's host object
never constructs or replaces, only reads and annotates (tabindex, focus, `data-*`/ARIA-state
attributes via `AriaDefaults`/`CustomStates`).

### Profile 4 — Encapsulated exception

Shadow DOM is an **opt-in** choice for a primitive with a demonstrated encapsulation need, never the
default. `rg attachShadow packages/view/src` returns **zero hits** as of this ADR — no shipped
StateBloom primitive uses Shadow DOM today. This profile is therefore **architecturally available,
not yet precedented**: nothing in the runtime forbids a hand-authored custom element from calling
`this.attachShadow(...)` and rendering into `shadowRoot` instead of light DOM, but `defineView` itself
hardcodes light-DOM rendering (the `define-view.ts` header, "no shadow root", the ADR-0010 headless
verdict) and offers no shadow-DOM option — a profile-4 component is necessarily hand-authored (profile
3's "eject" territory), not `defineView`-generated.

**Minimal example** (demonstrates the mechanism the platform and the runtime both already support;
not a shipped primitive):

```ts
class EncapsulatedWidget extends HTMLElement {
  connectedCallback() {
    if (!this.shadowRoot) {
      const root = this.attachShadow({ mode: 'open' });
      root.innerHTML = `<style>:host{display:block}</style><slot></slot>`;
    }
  }
}
customElements.define('sb-encapsulated-widget', EncapsulatedWidget);
```

**Ownership:** everything inside the shadow root belongs to the component; the consumer's light-DOM
children (if any, via a real `<slot>` — now legitimate, because a shadow root exists) are the
consumer's, following native slot-projection semantics rather than `inputs.content`'s one-time
capture. **Adopt this profile only when a primitive has a demonstrated encapsulation need** (style or
DOM-structure isolation a light-DOM primitive cannot get) — it is the deliberate exception ADR-0010
already reserves, not a second default.

## The one-writer rule (normative, applies to every profile)

At any point after an element connects, each DOM region under a StateBloom-owned host has exactly one
writer:

- **Profile 1/2 rendered output** (everything `template()` produced, including where `inputs.content`
  was interpolated): StateBloom is the sole writer. A host framework's own rerender must not reach
  into this region — see "What a host may safely rerender" below.
- **Profile 2's pre-capture children**: the consumer is the sole writer, until the one-time capture
  transfers ownership to StateBloom. There is no window where both write to the same nodes.
- **Profile 3's enhanced DOM**: the consumer is the sole writer of structure (creation, removal,
  reordering); the controller writes only the narrow annotation surface it owns (tabindex, focus,
  `AriaDefaults`/`CustomStates` attributes) and never structure.
- **Profile 4's shadow tree**: the component is the sole writer inside the shadow root; the consumer
  is the sole writer of light-DOM children in slots, exactly as any other Shadow-DOM component.

A violation of the rule — a host mutating StateBloom-rendered output directly, or a
`defineView` template attempting to relocate a profile-3 controller's caller-owned structure — is
outside every profile's guarantee. This is not a runtime-enforced invariant (nothing in `define-view.ts`
detects a host writing into its rendered output); it is a contract the consumer must uphold, the same
way React's "don't mutate the DOM inside a ref" rule is a contract rather than a runtime check.

## Attribute-backed props vs. rich property-only inputs

`defineView` has two orthogonal input channels, declared side by side in one `{ props, properties,
state, template }` call (`DefineViewOptions` in `define-view-types.ts`):

- **`props`** (`DefineViewOptions.props`): each becomes an observed, kebab-cased HTML attribute, a
  settable instance property, and a read-tracked signal — limited to coercible primitives (`string |
  number | boolean`).
- **`properties`** (`DefineViewOptions.properties`): each becomes a settable instance property backed by a
  signal, property-only — never an observed attribute, never coerced or stringified, updates deduped
  by `Object.is`. This is the channel for objects, arrays, callbacks, and `Renderable` content.

A name may not appear in both channels — doing so throws at definition time. The full decision table
lives at [`getting-started.astro#inputs`](../site/src/pages/getting-started.astro).

## Pre-upgrade property replay

A parser-created element can have a property assigned (`el.foo = x`) before its class registers and
the browser upgrades it — the standard "lazy upgrade" custom-element hazard. `defineView` handles both
channels identically (`installInputAccessors` in `define-view-inputs.ts`, which calls
`createInputSignal` for each `props` and `properties` entry): the constructor detects a pre-upgrade
own-data property with `Object.hasOwn(el, key)`, captures and deletes the shadowing own property
(`takeOwnProperty`, shared with `upgradeProperties`), and seeds the input's signal with the captured
value. The real accessors live on the prototype (`installInputPrototypeAccessors`), so the signal
holds the pre-upgrade value before the first read and nothing is lost. A pre-upgrade value
deliberately does **not** trigger attribute reflection even for a `reflectSet` key — it is a value
landing directly on the signal, not a live property write. When the element also carries a markup
attribute for that key, the property write is newer, so `skipUpgradeAttributeReplay` keeps the
upgrade's replayed attribute callback from overwriting it. Proven for `props` by
`define-view-inputs.test.ts` ("preserves a prop value assigned before the element is upgraded") and
for `properties` by the same file ("replays a rich property assigned BEFORE upgrade"); the attribute
precedence by `define-view-inputs.upgrade.test.ts`; reconnect preservation by
`define-view-inputs.test.ts` ("preserves rich-property values across disconnect and reconnect").

The hand-written compound elements give the same guarantee for their settable state properties:
`RadioGroupElement.value`, `ToggleGroupElement.value`/`values`, `ToggleElement.pressed`,
`AccordionElement.value`/`values` and `ResizableElement.value`. When it connects, each element
deletes a pre-upgrade own property of that name and assigns the value again through the real
setter (`upgradeProperties` in `packages/view/src/upgrade-properties.ts`, which shares the capture
step with `defineView`). The re-applied value wins over the matching attribute, emits no
`change`, and later assignments reach the setter. A grouped `ToggleElement` follows its group, as
for any `pressed` write. Proven by the "a property assigned before the tag is defined" cases in each
element's `*.lifecycle.test.ts`.

## Callback-property vs. genuine DOM-event boundary

This boundary is **not** decided inside `define-view.ts` — it is a repo-wide policy stated in
`guides/statebloom_runtime_authoring_contract.md` §2, which this ADR cites rather than
restates (and does not reopen its scope): typed **callback-props**, declared under
`properties`, are the convention for component APIs; `CustomEvent` is reserved for true
framework-boundary seams where the emitter cannot know who is listening. `props` cannot carry a
callback at all (attribute-backed, coercible-primitives-only); a callback-shaped input is therefore
always a `properties` entry.

## What a host framework may safely rerender

A host framework (React, Vue, or any other vdom-based parent) may re-render **around** a StateBloom
element — re-evaluate its own vdom, decide the element's props/attributes should change, and write
those props/attributes through StateBloom's public property/attribute setters — without violating the
one-writer rule, because that write lands on `defineView`'s own accessor (which schedules a StateBloom
re-render through the normal signal path) rather than on the rendered light-DOM output directly. A
host must **not** re-render _into_ the element's children by replacing or patching nodes StateBloom's
own `template()` produced; per the one-writer rule above, that region belongs to StateBloom.

**What is and is not proven by the React-interop POC.** The React-interop POC
(`examples/framework-interop-conformance`, scenario 1) proves that a real React function
component can embed a registered StateBloom custom element, and that the element's own
internally-triggered re-renders are invisible to and unmolested by React. It does **not** exercise
host-side rerender-while-mounted: neither test calls `render()`/`rerender()` a second time or changes
the parent's own state/props after mount, so React's reconciler never revisits the
`createElement(HELLO_COUNTER_TAG)` slot a second time. It also exercises no write-back: the wrapping
component's own comment states React "only ever places the element's tag and leaves it alone," with no
callback-prop or event wiring back into React state. This is the gap: the POC does not define the general ownership rule — it demonstrates the rule is
satisfiable, not that it holds under host-driven reconciliation. The conformance matrix closes this
gap with a real host-rerender and a real round-trip-binding scenario (see "Test coverage mapping"
below).

## No-JS / pre-upgrade behavior, and its honest limits

Before a `defineView` module loads and registers its tag, an authored element with that tag name is an
unresolved custom element — the browser treats it as `HTMLUnknownElement`, inert, with no defined
rendering behavior of its own beyond displaying its light-DOM children as plain markup (an
unregistered `<sb-user-card>` shows its light-DOM `<button>Edit</button>` verbatim, unstyled by
whatever CSS the eventual component would apply). StateBloom ships no `:not(:defined)`
fallback-styling convention today (`rg ':defined'` across `packages/view/src` and `site/src`
returns no hits outside `define-unregistered-element-check.ts`'s `customElements.whenDefined` dev
diagnostic) — an adopter wanting a no-JS-visible fallback state must author it themselves. This is an
honest limitation, not a designed feature: StateBloom is a client-rendered, JS-required component
model.

## Why this is not SSR hydration

StateBloom does not reconcile server-rendered internal view markup against a client-side
render — there is no "hydration" step matching an existing DOM tree node-for-node against a virtual
representation. Every StateBloom element's _own_ rendered output (profile 1/2's template result) is
produced fresh by the client-side render effect on first connect, regardless of whether markup for it
happened to exist beforehand; profile 2's capture-and-relocate mechanism only ever applies to
**declaratively-authored content the consumer wrote between the tags**, never to markup a server
happened to pre-render for the component's _own_ internal output. `coming-from-react.astro` states
this explicitly for adopters: StateBloom is "zero-hydration islands, not SSR" — a custom element
upgrades against whatever markup already exists in the page with no server-render reconciliation of
its own light DOM (`site/src/pages/coming-from-react.astro`, section `#no-ssr`). `one_spectrum_tutorial.md`
correspondingly names "SSR/declarative-shadow-DOM needs that fall outside `defineView`'s light-DOM
rendering model" as a case for ejecting entirely (its "When to use which stage" section) — SSR is out of scope for `defineView`,
not a variant of it.

## Non-goals

This ADR does not promise, and StateBloom does not implement:

- **No SSR/hydration.** See above — nothing in this contract reconciles server-rendered internal view
  markup against the client render.
- **No live `MutationObserver` child binding.** Profile 2's `inputs.content` is a one-time capture by
  design; a future "named content zones" concept (blocked on a TypeScript 7 tooling crash) extends the _shape_ of what is captured, not the timing.
- **No server-patch protocol.** There is no wire format or mechanism for a server to push incremental
  DOM patches into a StateBloom-rendered region.
- **No Shadow DOM default.** Profile 4 is the explicit, opt-in exception (ADR-0010); light DOM remains
  the default for every other profile.

## Test coverage mapping, and what happy-dom cannot prove

Every lifecycle/ownership claim above that cites a `define-view*.test.ts` test runs today under
happy-dom (`packages/view/package.json`'s `devDependencies`), not a real browser. happy-dom proves
DOM-tree shape, node identity, attribute/property values, and callback invocation correctly for all
of the citations above — that is sufficient for the capture/replay/reconnect/HMR mechanics, which are
pure DOM-graph operations. It is **not** sufficient for, and this ADR does **not** claim verified,
the following, each covered by a real-browser or cross-host suite where noted:

- Real focus/keyboard behavior (`RovingTabindexController`'s actual tab-order and visible-focus
  behavior in a real rendering engine) — profile 3's example above is grounded in the controller's
  contract, not a verified real-focus assertion.
- Real custom-element upgrade timing and parser-created-element ordering exactly as a browser's HTML
  parser produces it (happy-dom approximates but does not implement the full custom-element upgrade
  reaction queue). `scripts/check-native-upgrade-conformance.mjs` proves this in chromium, webkit and
  firefox via a static fixture with genuinely parser-created, pre-upgrade markup and a deliberately
  delayed defining-module import. It also proves that focus held on a captured descendant at the
  moment of capture survives the capture-and-relocate move, which a real browser's blur-on-disconnect
  behavior puts at risk (happy-dom cannot model focus/blur); `connectedCallback` saves and restores
  that focus. The real-browser native-upgrade / light-DOM conformance suite
  (`scripts/check-native-upgrade-conformance.mjs`) covers it.
- The unresolved-custom-element / pre-upgrade visual behavior described in "No-JS / pre-upgrade
  behavior" above (happy-dom has no paint step to observe this against).
- Host-side rerender-while-mounted and round-trip write-back for React, Vue, Svelte, Solid and
  Angular hosts. `examples/framework-interop-conformance` proves this for React 19, Vue 3, Svelte 5,
  Solid 1.9 and Angular 22, plus a plain-DOM control. One shared specification
  (`src/spec/conformance-spec.ts`) runs against every host in two legs: happy-dom on every push inside
  the `test` stage, and a real browser (chromium/webkit/firefox) on demand via `pnpm
  check:framework-interop`. Its cases include an identity-preserving host rerender that
  must not reset element-owned state, a key-driven replacement that must be reported as replacement
  rather than state loss, and a round-trip binding asserted to converge within an explicit bound, with
  the equal-value write-back case asserted to terminate without re-emitting. Angular is exercised
  through its JIT compiler only; the AOT build needs a TypeScript version this repository does not
  use.
- Shadow DOM / slot-projection behavior for profile 4, since no in-repo primitive exercises it yet.

Still unproven: `RovingTabindexController`'s real tab-order behavior, pre-upgrade PAINT-level visual
behavior, and profile 4's shadow-DOM path.

### Host-boundary findings from the conformance matrix

Each is measured rather than reasoned:

- **An `on*`-named callback-prop is never delivered as a DOM property by the hosts.** React 19 and
  Svelte 5 turn `onCountChange` into `addEventListener('CountChange')`; Vue 3 turns it into
  `addEventListener('count-change')`; Solid derives a third name (`onCountChange` → `countchange`,
  lowercased) and offers `prop:` as the declarative property channel; Angular rejects
  `[onCountChange]` outright (NG0306), and the `(CountChange)` binding its error message proposes is
  the React/Svelte derivation, so the callback is lost silently. Since
  `guides/statebloom_runtime_authoring_contract.md` §2 makes typed callback-props the
  component-API convention, every adopter meets this. The "Callback-property vs. genuine DOM-event
  boundary" section above states the policy; this is what the policy costs at the host boundary.

  §2 therefore requires an API that crosses a host boundary to ship BOTH channels: the
  callback-prop, and a declared `CustomEvent` emitted from the same call site with the same detail,
  so the host's interception lands on something real. Per-host escape hatches (Vue's `.prop`
  modifier, an element reference in React and Svelte) are the fallback for a callback-prop that has
  no paired event. The event name is **kebab-case**, the only shape reachable from all hosts. A
  colon-namespaced name is rejected at Svelte **compile time**, and a kebab-case name has no
  universal _subscription_ spelling (React and Svelte write `oncount-change`, Vue writes
  `@count-change`), so there is one canonical name and several bindings. Angular's
  `CUSTOM_ELEMENTS_SCHEMA` is a compiler requirement adopters must meet.

- **Before the tag is defined, React, Vue and Svelte fall back to the attribute channel**, so a rich
  object is stringified and lost unless the host assigns it through its element reference. That
  assignment is exactly the own-data-property input "Pre-upgrade property replay" above is specified
  against. Solid and Angular write properties rather than attributes before the tag is defined, so
  the loss does not occur for them.
- **A framework's conditional block re-creates the element.** The documented reconnect contract —
  same node re-inserted, `state()` not re-run, projected content kept with no re-capture, terminal
  disposer not re-armed — is reachable only by moving the node itself, which no vdom host does.
- The dev diagnostic that flags a likely-lost callback-prop derives the event name each host would
  use, including Solid's lowercased form.

## Consequences

Positive:

- One document an adopter or implementation agent can point to instead of assembling the contract
  from `define-view.ts` comments, closed issues, and scattered site pages.
- The one-writer rule gives the conformance matrix a normative target to test against, rather than
  inferring one from behavior.
- Profile 4 is named and bounded before any primitive needs it, rather than being improvised the first
  time encapsulation is required.

Tradeoffs:

- The one-writer rule is a contract, not a runtime-enforced invariant — nothing detects a host writing
  into StateBloom-rendered output. Enforcing it would require new runtime machinery (e.g. freezing
  rendered subtrees), which is out of scope here and not proposed.
- Profile 4 is documented ahead of precedent; if a real encapsulated primitive's needs diverge from
  the minimal example above, this ADR's profile-4 section may need revision once that primitive ships.

## Rejected alternatives

- **A single "hydration-compatible" profile instead of four distinct ones.** Rejected: it would
  either overclaim SSR reconciliation StateBloom does not do, or force every consumer through the
  heaviest-weight mental model even for the common self-rendering case.
- **Runtime-enforced ownership (e.g. freezing rendered DOM against external mutation).** Rejected as
  out of scope for a documentation ADR — it is a real, separate engineering proposal with its own
  performance and escape-hatch tradeoffs, not implied by ratifying the existing contract.
- **Treating the React-interop POC as sufficient proof of the general ownership rule.** Rejected — see
  "What is and is not proven by the React-interop POC" above; this ADR states the gap explicitly rather than let the POC's positioning
  overstate its own coverage.
