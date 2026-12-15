# ADR-0010: Native compound parts for compound primitives (StateBloom view layer)

- Status: Accepted
- Date: 2026-07-14
- Scope: the composition-model convention — how a StateBloom _compound_ primitive (one made of
  several coordinated elements: a trigger, a popover, a set of items) is authored and wired.
- Related: ADR-0006 (Reactive Controller protocol + `defineElement`/`tag()` registration — the
  machinery this builds on), ADR-0008 (`data-*` state-exposure styling contract — the parts' visual
  seam), the `context.ts` WC-CG context protocol (how a Root hands state to its parts),
  `AnchorController`, `RovingTabindexController`, and Select (the reference implementation, with the
  four other compound primitives following this convention).
- Supersedes nothing.

> **One-line rule.** A StateBloom compound primitive is a **family of custom elements** — a Root that
> owns state and provides it over the context protocol, plus coordinated child part-elements that
> consume it. The element IS the composable unit; there is no `asChild`.

## Context

StateBloom's simple primitives are settled. Stateless ones are config-object template functions
(`button()`, `input()`, D2 in `design_system_authoring.md`); a genuinely stateful-but-single one is a
custom element configured through one `configuration` setter (`ComboboxElement`, `SliderElement`). But
the next tier — Select, Dialog, Popover-with-parts, Tabs-with-parts, Accordion — is **compound**: the
consumer composes several sub-elements (a trigger, a content popover, a list of items) that must share
state (which item is selected, whether the popover is open, which item is highlighted) and coordinate
behavior (keyboard, focus, positioning) across the boundaries between them.

The reference point every contributor reaches for is Radix UI, whose compound API is
`<Select.Root><Select.Trigger/><Select.Content><Select.Item/></Select.Content></Select.Root>`, with
state shared through React context and an `asChild` prop to merge a part's behavior onto an arbitrary
child element. The question this ADR answers is: **what is the web-native equivalent, given that StateBloom
is owned custom elements over light DOM with a signals core (ADR-0006), not React?**

Two facts constrain the answer, and both turn out to make it _easier_, not harder:

1. **The coordinating machinery already exists.** A Root needs three things to coordinate parts: a way
   to pass state down without prop-drilling (`context.ts`'s `ContextProvider`/`ContextConsumer`), a keyboard/focus manager (`RovingTabindexController`, or the `aria-activedescendant`
   model `ComboboxElement` already uses), and anchored positioning (`AnchorController`). None of
   this is new. This ADR is a **composition convention over existing primitives**, not a new runtime.
2. **A custom element is already a re-taggable, composable unit.** The whole reason React needs
   `asChild` is that a React component renders a fixed DOM element and `asChild` is the escape hatch to
   swap it. A custom element has no such constraint: `<sb-select-trigger>` already _is_ its own
   element, the consumer already controls its light-DOM content and can style it however they like, and
   there is no wrapper element being forced on them to merge away.

## Decision

### 1. Compound primitives are native compound parts: a Root + coordinated child elements

A compound primitive ships as a **family of custom elements**:

- a **Root** element that owns all shared state and coordination, and
- one or more **part** elements the consumer nests inside the Root.

The consumer authors them declaratively (prefix-neutral `sb-*` in StateBloom docs; the host app
renders `sb-*` — see §4):

```html
<sb-select value="b">
  <sb-select-trigger>Choose…</sb-select-trigger>
  <sb-select-content>
    <sb-select-item value="a">Alpha</sb-select-item>
    <sb-select-item value="b">Beta</sb-select-item>
  </sb-select-content>
</sb-select>
```

This is Radix's ergonomics — a familiar, discoverable, composable shape — expressed in the web
platform's own units. It preserves the owned-element / React-retirement architecture:
no framework, no shadow DOM, light-DOM children the consumer styles directly.

### 2. The Root provides state over the context protocol; parts consume it

The Root creates one `ContextProvider` (`context.ts`) over a `createContext` key and hands down
a single **stable handle object** carrying the compound's state **and** the callbacks parts invoke to
drive it. Parts attach a `ContextConsumer` (or the `consume()` sugar) to grab that handle.

The reactive fields on the handle are **signals** (`ReadonlySignal`), not plain values. This is the
deliberate, signals-first shape ADR-0006 committed to, and `context.ts`'s own header endorses it:
because the provided object is stable, the provider never has to re-notify (no fan-out churn, no
re-entrancy hazard from a part registering during the provider's own notification), and each part
subscribes _precisely_ to the state it renders by reading those signals inside its own `effect()`. A
selection change re-runs only the effects that read `selectedValues`; an open/close change re-runs only
the effects that read `open`.

The handle also exposes stable **callbacks** (`select(value)`, `setOpen(next)`, `highlight(value)`,
`registerItem(handle)`, …). A part calls these to drive state; it never mutates Root state directly and
never reads a sibling. The context handle is the **only** seam between Root and parts — this is what
makes each part independently testable and the whole thing free of the tangled cross-references a
hand-wired version would grow.

### 3. The Root owns keyboard, focus, and positioning; parts own their own DOM

Responsibility split, non-negotiable so the four followers are consistent:

- **The Root owns keyboard and focus.** It attaches the key handler (the events bubble up from the
  focused part), runs the WAI-ARIA APG interaction model, and decides where DOM focus lives. Pick one
  active-item model and **document which**: either roving tabindex (`RovingTabindexController`, focus
  moves onto the active item) or `aria-activedescendant` (focus stays put, the active id is pointed at).
  Select follows `ComboboxElement`'s precedent — `aria-activedescendant`, focus stays on the trigger —
  because the popover pattern keeps focus on the trigger throughout.
- **The Root owns positioning.** It hosts the `AnchorController` (the single floating-ui site,
  D6) anchoring the content popover to the trigger, and starts/stops it as the popover opens/closes.
- **Each part owns only its own DOM**: its `role`, its `aria-*`, and its ADR-0008 `data-*` state
  attributes. A trigger sets `aria-haspopup`/`aria-expanded`/`aria-controls` on itself; an item sets
  `role="option"`/`aria-selected`/`data-selected`/`data-highlighted` on itself; the content sets
  `role="listbox"`/`aria-multiselectable` on itself. Parts derive all of this reactively from the
  context signals.

### 4. Prefix-neutral tags; registration via the guarded define path

Part tags are prefix-neutral, exactly as ADR-0006 §2 established: a local name resolves to
`<prefix>-<localName>` (`tag('select-trigger')` → `sb-select-trigger`; the host app keeps the `sb` prefix
for library elements per ADR-0012), and every element registers through the guarded, idempotent,
collision-aware `defineElement` — never a bare `customElements.define` and never a droppable module
side-effect (the side-effect-registration landmine). A **compound** primitive registers a _family_ of
tags, so its registrar takes a **prefix** and defines all the parts together — the compound analog of
`defineCombobox`'s single-tag `defineSelect(prefix?)`. Consumers keep registration reachable with a
bare side-effect import of the module, the same idiom the gallery uses for every other element.

### 5. Config objects stay where they are ergonomic

This convention is for **compound** primitives only. A stateless primitive stays a config-object
template function (`button()`); a stateful-but-single primitive stays a one-`configuration`-setter
element (`ComboboxElement`, `SliderElement`). Adopting parts+context for those would add ceremony with
no composition to justify it. The dividing line is whether the consumer must _compose several
coordinated sub-elements_ — only then is it compound.

## The reference implementation — Select

Select is the first primitive built to this convention and the exemplar the other four copy. It lives
at `packages/view/src/overlays/select.ts`:

- **`SelectElement`** (Root) — owns `open`/`selectedValues`/`highlighted`/registered-items as signals,
  provides `SELECT_CONTEXT`, owns the APG select-only-combobox keyboard model (type-ahead, arrows,
  Home/End, Enter/Space, Escape), hosts the `AnchorController`, is **form-associated** (single: the
  value under the element's `name`; multiple: a `FormData` of `name=value` entries), and emits a
  `change` `CustomEvent`. Supports single AND multiple selection.
- **`SelectTriggerElement`** — `role="combobox"` + `aria-haspopup="listbox"`/`aria-expanded`/
  `aria-controls`/`aria-activedescendant`; shows the selected label or its authored placeholder text;
  click toggles open.
- **`SelectContentElement`** — `role="listbox"` (+ `aria-multiselectable` when multiple), positioned by
  the Root's anchor, hidden when closed; `mousedown`-preventDefault keeps focus on the trigger.
- **`SelectItemElement`** — `role="option"` + `aria-selected` + `data-selected`/`data-highlighted`;
  registers with the Root so the Root knows the option set/order; click selects, pointer-enter
  highlights.

A shared, non-template-rendering `ReactiveControllerHost` base (`CompoundHostElement`) lets the Root
and every part host controllers (`ContextProvider`/`ContextConsumer`/`AnchorController`) exactly as any
ADR-0006 host does — distinct from `defineView`, which owns and re-renders the element's light DOM (a
compound Root must _not_, because the parts _are_ its children). That base is the reusable seed the
four followers inherit.

Coverage: `packages/view/src/overlays/select.a11y.test.ts` (jsdom) asserts the context wiring,
the keyboard model, single + multiple selection, form-value contribution, aria wiring, and
cross-instance isolation. The `index.guard.test.ts` coupling guard proves zero app or i18n
imports.

## Consequences

Positive:

- Compound primitives get the familiar, composable Radix shape with **zero new runtime** — it is
  `context.ts` + `AnchorController` + the ADR-0006 host protocol + ADR-0008 `data-*`, composed. The
  four followers are variations on Select, not fresh designs.
- The context handle is the single seam, so each part is independently testable and the Root's state is
  the one source of truth — no cross-part references to keep consistent.
- Signals-on-the-handle means each part re-renders precisely the state it reads, and the provider never
  re-notifies — no `ContextRoot` buffering, no re-entrancy footgun.
- It preserves the owned-element/light-DOM/React-retirement architecture end to end.

Tradeoffs:

- More elements to register per primitive (a family, not one tag) — mitigated by the `defineSelect(prefix)`
  family registrar and the guarded define path.
- Connection ordering: in light DOM a Root connects before its parts (tree order), so a part's context
  request is answered on connect. A part that connects first, because its tag was defined before its
  Root's or the Root's provider was attached later, joins the Root once the Root starts providing
  (the `context-provider` announcement; see `context.ts`). A part with no Root ancestor stays inert.
- Two active-item models exist (roving vs `aria-activedescendant`); each primitive must pick and
  document one, or consistency erodes. This ADR makes the choice explicit rather than implicit.

## Rejected alternatives

- **Slots-only (a single element with named `<slot>`s / light-DOM query, no per-part elements).**
  Rejected: it collapses the parts back into one element that reaches into its children by query
  selector, which is exactly the tangled, hard-to-test coupling the context seam removes. It also loses
  the composable, individually-styleable, individually-addressable part elements that make the Radix
  shape ergonomic — the consumer could not put arbitrary attributes/handlers/classes on _the
  trigger_ as a first-class element. Named slots additionally imply shadow DOM, which the headless
  light-DOM verdict (ADR-0006 constraint 2) deliberately avoids.
- **`asChild` (merge a part's behavior/props onto a consumer-supplied arbitrary child).** Rejected, and
  this is the load-bearing rejection. `asChild` exists in React to solve a problem **custom elements do
  not have**: a React component renders a _fixed_ wrapper element, and `asChild` is the escape hatch to
  avoid that extra wrapper by merging props onto the child instead. A custom element is already the
  element — `<sb-select-trigger>` has no hidden wrapper to elide, the consumer already owns its
  light-DOM content and styling, and it is already re-taggable/composable. Re-introducing `asChild`
  would import React's prop-merging complexity (ref-merging, event-handler composition, the "single
  child only" constraint, `Slot`/`Slottable` machinery) to solve a problem that does not exist here.
  The web platform's answer to "compose behavior onto an element" is _the element_.
- **A parts+context convention for the simple primitives too (uniformity for its own sake).** Rejected:
  `button()`/`input()` have no parts to coordinate; wrapping them in a Root+context would add provider/
  consumer ceremony with nothing to share. The convention is scoped to genuinely compound primitives
  (Decision §5).
- **A bespoke per-primitive state-sharing mechanism (each compound invents its own).** Rejected: that is
  the world before ADR-0008, where every primitive invented its own signal. One documented
  convention (this ADR) is what lets the four followers be copies, and lets a consumer learn the shape
  once.

```

```
