# ADR-0008: Headless state-exposure styling contract (`data-*` state attributes)

- Status: Accepted
- Date: 2026-07-03
- Scope: the UI design system, the reference styled layer over the headless StateBloom core. The
  contract defines how a headless primitive exposes UI state for a consumer to style.
- Related: the headless "consumers bring their own styling" model, ADR-0006 (Reactive Controller
  protocol — the behavior half of the same headless primitives), and the reactive-controller
  authoring proof of concept, whose a11y primitive adopts this same contract
- Supersedes nothing.
- Amended: 2026-08-03 — see "Amendment: the validity seam" at the end
  of this document. The amendment does not reverse anything above; it closes the one gap this ADR
  left open (which channel wins when a single state has both an ARIA mirror and a `data-*` one).
- Amended: 2026-08-04 — see "Amendment: the unforgeable state channel, and the
  boundary it stops at" at the end of this document. It replaces the `data-*` channel with
  `:state()` **for custom elements only**, and records that the resulting two-channel split is
  permanent rather than a migration in progress. The follow-on question — whether `packages/ui`'s
  stateful children should _become_ custom elements so `:state()` could reach them — was declined on
  2026-08-04 and is recorded in that same amendment's closing section.

> **One-line rule.** A StateBloom headless primitive exposes each unit of UI state as a `data-*`
> attribute on the DOM node that carries the state, so a consumer can style it with plain CSS
> (`[data-selected] { … }`) or Tailwind arbitrary variants (`data-[selected]:bg-…`) — behavior in the
> primitive, appearance in the consumer, with the attribute as the seam between them.

## Context

StateBloom ships headless primitives: they own keyboard interaction, ARIA semantics, and
focus/selection state, and deliberately ship **zero styling** — "consumers bring their own styling"
(the headless model). The reference _styled_ layer is built on top of that headless core.

The gap this ADR closes: there was **no documented convention** for _how_ a headless primitive hands its
UI state (selected / cursor / open / disabled / …) to a consumer to style. Each primitive was free to
invent its own signal, and the flagship one already had. The owned virtual list
(`packages/view/src/virtual-list.ts`) set `aria-selected` correctly on each row host and toggled
bare `.selected` / `.cursor` CSS classes — but a grep of the entire application StateBloom was
extracted from (its CSS and templates) found **zero** consumers styling `.selected` or `.cursor`. So keyboard-first
multi-selection and the roving cursor in the flagship grid were **visually invisible** — a real UX
bug, not merely a docs gap. `aria-*` reached assistive tech but nothing reached the eye.

Two things had to be fixed together: (1) pick and document a state-exposure convention every future
StateBloom primitive follows, and (2) make the existing grid's state visible under that convention.

## Decision

### 1. UI state is exposed as `data-*` attributes on the state-bearing node

Every StateBloom headless primitive exposes each unit of interactive UI state as a `data-*` attribute on
the specific DOM element that _has_ that state (the row host, the option, the trigger — not a distant
ancestor). This is the Radix-style convention and it is the documented contract for all
StateBloom-bound primitives going forward. Consumers style off those attributes and nothing else:

```css
/* plain CSS */
[role='row'][data-selected] {
  background: var(--accent-soft);
}
```

```html
<!-- Tailwind arbitrary variant -->
<div class="data-[selected]:bg-accent-soft data-[state=open]:shadow-lg">…</div>
```

The primitive owns _which_ attributes exist and _when_ they are present; the consumer owns _what they
look like_. Neither reaches across that seam: a primitive never ships a color, and a consumer never
reads private state or re-derives selection — it reads the attribute.

### 2. Two attribute shapes — bare boolean presence vs. valued `data-state`

There are two shapes, chosen by the _kind_ of state, and this ADR pins which to use so future
primitives are unambiguous:

- **Boolean state → bare presence attribute** (`data-selected`, `data-cursor`, `data-disabled`).
  Present when true, **absent** when false. Never `data-selected="true"` / `="false"` — a value of
  `"false"` is a footgun (`[data-selected]` would still match it). Emit with
  `element.toggleAttribute('data-selected', isSelected)`. Style with `[data-selected]` /
  `data-[selected]:…`.

- **Enumerated / multi-valued state → a single valued `data-state` attribute**
  (`data-state="open"`, `data-state="closed"`, `data-state="checked"|"unchecked"|"indeterminate"`).
  One attribute carrying the current value, styled with `[data-state='open']` /
  `data-[state=open]:…`. Use this — not several mutually-exclusive boolean flags — whenever the
  states are exclusive, so the DOM can never represent an impossible combination.

**Why this split:** it mirrors Radix exactly (Radix uses bare `data-disabled` / `data-highlighted`
for booleans and valued `data-state` for open/closed, checked, etc.), so the contract is already
familiar and battle-tested, and it keeps each attribute honest — a boolean can't carry a stringly
`"false"`, and an enum can't be in two states at once.

### 3. Back-compat: keep the existing `.selected` / `.cursor` classes

The virtual list's existing `.selected` / `.cursor` classList toggles are **retained**. No test
relies on them being removed, nothing styles them today, and keeping them avoids any risk of
regressing a future or out-of-tree consumer that may have keyed off them. The `data-*` attributes are
**additive** — emitted right next to the class toggles in the same per-row effect.

### 4. Apply the contract to the flagship grid + ship the reference styling

`virtual-list.ts` emits, per row host (the pooled `role="row"` data-row element), alongside the
retained `aria-selected` / `.selected` / `.cursor`:

```ts
host.toggleAttribute('data-selected', isSelected);
host.toggleAttribute('data-cursor', isCursor);
```

`isSelected` is set membership, falling back to the roving cursor when the selection set is empty
(single-select parity — the same rule `aria-selected` already used); `isCursor` is exactly the roving
cursor row. The reference styling was a consumer stylesheet rule under
`@layer components`, using only existing design tokens
(`--accent-soft` / `--accent-soft-text` for the selected tint, `--focus-ring` for the cursor's inset
ring), never invented hex. Selected rows read as a background tint; the cursor row reads as a distinct
inset outline, so the two signals are independently visible (a row can be selected, cursored, or both).

## Consequences

Positive:

- There is **one** documented state-exposure convention every StateBloom primitive follows, so the
  reference styled layer and any third-party consumer have a stable, framework-neutral seam
  (`data-*` in the DOM) instead of per-primitive ad-hoc signals.
- The flagship grid's selection and roving cursor are **visible** — verified by CSS keyed on `[role='row'][data-selected]` / `[data-cursor]` and by unit
  tests asserting the attributes' presence/absence.
- The contract is Tailwind-native (`data-[selected]:…`, `data-[state=open]:…`) and plain-CSS-native
  at once, so consumers are not forced into a styling toolchain.

Tradeoffs / limitations:

- Two parallel signals (`data-*` attributes **and** the legacy `.selected` / `.cursor` classes)
  ride on each row. This is deliberate back-compat, not duplication with intent to keep both forever;
  the classes can be retired once nothing depends on them.
- `data-*` attributes are global (not scoped to a shadow root), so a consumer's selector must be
  specific enough (`[role='row'][data-selected]`, not a bare `[data-selected]`) to avoid colliding
  with another primitive's boolean attribute of the same name on the same page.

## Adoption

- **A primitive authored after this ADR is expected to be _born under_ this contract** — it should expose its state as `data-*` from the start (bare presence for booleans, a
  valued `data-state` for enumerated state) rather than inventing a bespoke signal or shipping styling
  of its own.
- The headless a11y primitive from the reactive-controller authoring proof of concept
  (`RovingTabindexController`) should likewise adopt this contract for its selected/active state.

## Rejected alternatives

- **Valued `data-selected="true"|"false"` for boolean state.** Rejected: `[data-selected]` matches an
  element whose attribute is literally `"false"`, so a stringly boolean silently mis-selects. Bare
  presence (`toggleAttribute`) makes "absent = false" unambiguous and is the idiomatic Radix boolean
  form. (Valued attributes are reserved for genuinely multi-valued state via `data-state`.)
- **Keep styling off `.selected` / `.cursor` classes only.** Rejected: classes work, but the ecosystem
  convention consumers expect from a headless library is `data-*` (Radix, and the Tailwind
  `data-[...]` variant is built for exactly this). Standardizing on classes would make StateBloom
  idiosyncratic for no benefit. The classes are kept for back-compat, not promoted as the contract.
- **A single valued `data-state` for the grid row too** (e.g. `data-state="selected cursor"`).
  Rejected: selection and cursor are **independent** on a grid row — a row can be selected, cursored,
  both, or neither — so they are two orthogonal booleans, not one enum. `data-state` is reserved for
  genuinely exclusive state (open/closed, checked/unchecked).
- **Expose state only via `aria-*` and let consumers style off ARIA
  (`[aria-selected='true']`).** Rejected: ARIA is an accessibility contract, not a styling one;
  overloading it couples visual design to assistive-tech semantics and breaks for state that has no
  ARIA mirror (e.g. a roving cursor distinct from `aria-selected`). `data-*` is the neutral styling
  seam; `aria-*` stays for assistive tech. (Both are emitted; they are not the same channel.)

---

## Amendment: the validity seam

- Added: 2026-08-03
- Context: web-standards conformance. `internals.ariaInvalid` reflection and `:user-invalid` both
  implement against the seam this amendment names.

### Why this amendment exists

The body of this ADR rejected "style off `aria-*`" as a general principle, but never said which
channel wins for a state that has **both** an ARIA mirror and a `data-*` one. Validity is that
state, and the gap showed: `input.ts`, `textarea.ts` and `input-otp.ts` mirrored validity as
`data-invalid` and styled off it, while `date-picker.ts` styled off `aria-[invalid=true]:` — eight
occurrences that never adopted the seam. Validity could be carried by up to five channels once the
conformance work lands.

This is a correctness problem, not a tidiness one. `internals.ariaInvalid` reflects validity through
`ElementInternals.ariaInvalid`, which sets the accessibility-tree semantic **without writing a DOM
attribute**. Every `aria-[invalid=true]:` utility therefore stops matching once that is in place —
including `forced-colors:aria-[invalid=true]:border-dashed`, the forced-colors affordance that
must be guaranteed, because under forced colors the destructive border colour collapses into the ordinary one
and only `border-style` still distinguishes the two. The control would keep announcing correctly
while its visible invalid state silently disappeared.

### Decision

**`data-invalid` — the bare-presence attribute this ADR already defines (§2) — is the single
_authored_ styling seam for consumer-declared validity.** It is emitted on the node that carries the
state (§1: the trigger, the field, the endpoint input) and mirrored onto the element host, so
`sb-input[data-invalid]`, `sb-textarea[data-invalid]` and `sb-date-picker[data-invalid]` are one
uniform consumer selector.

Each remaining channel has exactly one job, and they are not interchangeable:

| Channel                            | Owner           | What it is for                                                                                               | May be styled against?                    |
| ---------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------ | ----------------------------------------- |
| `data-invalid` (bare presence)     | the primitive   | **The** authored styling seam for consumer-declared validity                                                 | **Yes — this one**                        |
| `aria-invalid` attribute           | the primitive   | Accessibility tree only. Emitted from the same derivation, right beside `data-invalid`, so they cannot drift | **Never**                                 |
| `internals.ariaInvalid` reflection | the primitive   | The same a11y-tree semantic without a DOM attribute — the reason the split has to exist                      | **Never** (it cannot be, by construction) |
| `:user-invalid`                    | the **browser** | Post-interaction validity of a native constraint — see the next subsection                                   | Yes, but for a different question         |

Emit both `aria-invalid` and `data-invalid` from **one** derived boolean, on the same element, on
adjacent lines. Two derivations is how they drift.

### `:user-invalid` is complementary, not an alternative

`:user-invalid` is **browser-owned post-interaction** state: the UA sets it only after the user has
interacted with a control that fails its own native constraint validation, which is what makes it the
right tool for "don't shout at someone who hasn't typed anything yet". The authored seam is
**consumer-declared** validity: an application (or a server round-trip) telling the component "this
value is wrong", possibly before any interaction and possibly for a reason no native constraint can
express.

These answer different questions and a component may need both — for example a plain
`:user-invalid` treatment on first blur, plus a `[data-invalid]` treatment for a server-rejected
value. The `:user-invalid` treatment does **not** replace, subsume, or get styled through
`data-invalid`, and neither collapses into the other.

### Why not `:state(invalid)`

Considered and not chosen **now**, for four reasons, and the dependency is recorded rather than left
implicit:

1. **Sequencing.** The custom-states migration is ordered _after_ the validity seam. There
   is no custom-states infrastructure in the tree at the time this amendment lands, so naming
   `:state(invalid)` as the seam would define a contract against an unbuilt dependency.
2. **Baseline tier cost.** `:state()` is Baseline `newly` (ADR-0011, verified 2026-08-03). ADR-0011
   §2 requires a `@supports`/capability-check fallback plus a dated row in
   `scripts/statebloom-guards/baseline-fallback-expiries.tsv` before adopting a `newly` feature as a _primary_
   mechanism. A plain DOM attribute carries zero interop risk and needs neither.
3. **Tooling.** Tailwind 4.2.1 ships no built-in variant for `:state()`; it needs a hand-registered
   `@custom-variant`. `data-[invalid]:` is Tailwind-native today.
4. **Test hazard.** jsdom has no `ElementInternals.states`, and `matches(':state(x)')` returns
   `false` rather than throwing — a migrated assertion would silently false-pass. Building the
   regression test this seam needs on top of an untestable primitive defeats the purpose.

This does not foreclose `:state()` permanently. If custom states land broadly, reconsidering
_other_ boolean flags is a separate decision on its own merits; this amendment settles the validity
seam under today's constraints.

### Enforcement

A documented convention was judged insufficient here, because the failure mode is invisible: an
`aria-[invalid=…]` styling hook keeps announcing correctly and simply stops painting. So the rule is
a gate — `pnpm run check:aria-invalid-styling`, which runs on every change, with a negative control that
plants the violation (`pnpm run test:guards`). It flags both the `aria-[invalid…` Tailwind variant and
the `[aria-invalid…` attribute selector (`[&[aria-invalid=true]]:`, `has-[[aria-invalid]]:`, a plain
CSS rule) in every `.ts`/`.tsx`/`.css` file under `packages/ui` (its sources, `tokens.css`,
`variants.css`, the generated `styles.css` and `themes/`) and `packages/view/src`, and the consuming
application's source where there is one; it deliberately does **not** flag the `aria-invalid` attribute itself (that
channel must keep being emitted), comments, or test files. It fails loud on an empty file list rather
than reporting a green scan of nothing.

Unit-level assertions back it up per primitive: the date-picker suites assert that the trigger and
each entry field carry bare-presence `data-invalid` alongside `aria-invalid`, that both drop when
valid, and that the rendered class string contains `data-[invalid]:border-destructive` and
`forced-colors:data-[invalid]:border-dashed` and no `aria-[invalid` at all.

### Not affected

`fieldErrorId` (`packages/view/src/forms/`) stays **validity-independent** — the id is
returned unconditionally so `aria-describedby` can be pointed at it and stripped from it again as a
field fails and recovers. Nothing in this amendment touches the id/`describedby` wiring; it changes
only which attribute a styling rule keys off.

`switch.ts` and `slider.ts` have no validity concept — they reference `data-invalid` only in prose,
as a cross-reference to the bare-presence idiom they use for their own flags. This amendment does
not give them one.

---

## Amendment: the unforgeable state channel, and the boundary it stops at

- Added: 2026-08-04
- Context: web-standards conformance.
- Related: ADR-0011 §2 and its `:state()` amendment (why this migration ships with no fallback);
  `ElementInternals` ARIA reflection (the same handle); the closing section of this amendment
  (the follow-on question of making plain children custom elements — declined 2026-08-04), which
  rests on a measurement of what this repo's verification stack can and cannot see through
  internals

### Why this amendment exists

§1 of this ADR puts UI state in a `data-*` attribute on the state-bearing node. That is right about
the _seam_ — behavior in the primitive, appearance in the consumer — and wrong about the _channel_
for state the element itself owns, because an attribute is writable by anyone. A consumer, a stray
`querySelectorAll` sweep, or a userscript can set `data-selected` on an unselected option; the
option then paints as selected while the element's real state says otherwise, and the element has no
way to notice or refuse. Visual state silently desynchronises from truth.

`ElementInternals.states` (a `CSSStateSet`; Baseline `newly` since 2024-05-17) is the platform's
answer. The handle is private to the element, so `states.add('selected')` is unreachable from
outside, and the styling seam becomes `app-option:state(selected)`.

### Decision

**Where the state-bearing node is a real custom element, its own UI state is exposed as a custom
state on `ElementInternals.states` and styled `:state(name)`. The `data-*` attribute for that state
is deleted outright, not kept as a mirror.**

A retained mirror would be self-defeating rather than merely redundant: if the compiled CSS keeps
`:is(:state(selected), [data-selected])`, forging `data-selected` still changes rendering, which is
the exact defect the migration closes. Pre-release there are no published consumers to protect
(the first public release follows this work), so there is nothing to deprecate _for_.

Migrated, all in `packages/view/src`:

| Element                                         | Replaces                                  | Exposes                                                   |
| ----------------------------------------------- | ----------------------------------------- | --------------------------------------------------------- |
| `RadioElement`                                  | `data-checked`, `data-disabled`           | `:state(checked)`, `:state(disabled)`                     |
| `ToggleElement` (both sync paths)               | `data-state="on"\|"off"`, `data-disabled` | `:state(on)`, `:state(disabled)`                          |
| `AccordionItemElement`, `AccordionPanelElement` | `data-state="open"\|"closed"`             | `:state(open)`                                            |
| `AccordionTriggerElement`                       | `data-state`, `data-disabled`             | `:state(open)`, `:state(disabled)`                        |
| `SelectTriggerElement`                          | `data-state="open"\|"closed"`             | `:state(open)`, `:state(disabled)`, `:state(placeholder)` |
| `SelectContentElement`                          | `data-state="open"\|"closed"`             | `:state(open)`                                            |
| `SelectItemElement`                             | `data-selected`, `data-disabled`          | `:state(selected)`, `:state(disabled)`                    |

### §2's two shapes collapse to one

A `CSSStateSet` is a `Set<string>`: there is no `:state(x=y)`. So the valued `data-state` shape §2
defines **has no analogue** and converts to §2's other shape — bare presence — by keeping only the
"true" side as a state name and letting the base rule style the other: `open` (never `closed`), `on`
(never `off`). Declaring both names would reintroduce the impossible-combination §2 exists to
prevent, because both could be absent at once. `packages/ui/variants.css` therefore ships a
`state-open` variant and deliberately no `state-closed`.

This applies only to state that migrated. `data-state="checked"|"unchecked"|"indeterminate"`
(`checkbox.ts`) and `data-state="determinate"|"indeterminate"` (`progress.ts`) keep §2's valued
shape unchanged — see the boundary below.

### The boundary: this replaces `data-*` for custom elements ONLY, and that split is permanent

`attachInternals()` throws `NotSupportedError` on anything that is not a custom element (verified
against this repo's jsdom 29: _"Unable to attach ElementInternals to non-custom elements"_). A large
part of StateBloom's state is carried on nodes that are **not** custom elements, and for those §1's
`data-*` contract stands entirely unchanged:

- **Plain templated children.** `packages/ui`'s styled factories render state onto `<button>`,
  `<label>` and `<span>` inside a lit template — `switch.ts`, `tabs.ts`, `checkbox.ts`, `slider.ts`,
  `date-picker.ts`, `progress.ts`.
- **Consumer-authored nodes.** The overlay family writes to `this.querySelector('[data-menu-content]')`
  and friends — a `<div>` the consumer wrote (`menu-`, `menubar-`, `context-menu-`, `popover-`,
  `tooltip-element.ts`).
- **Generated hosts.** `virtual-list.ts`'s pooled row hosts are `document.createElement('div')`.
- **`data-highlighted`,** even on `SelectItemElement`, which _is_ a custom element: it is the Root's
  roving highlight projected onto an option, and the identical selector is used by the menu/combobox/
  command families whose items cannot carry a custom state. Splitting one styling vocabulary in two
  buys nothing.

Hoisting per-child state onto the custom-element ancestor does not rescue these. A host has exactly
**one** state set, and `tabs.ts`, `date-picker.ts` and `virtual-list.ts` each have _N_ independently
stateful children; `sb-tabs:state(selected)` cannot say _which_ tab.

**Treat this split as the settled shape, not a migration in progress.** Both channels are correct in
their own domain, and a contributor adding a primitive should pick by asking one question: _is the
node carrying this state a custom element?_ If yes, `:state()`; if no, `data-*` per §1/§2. The
separate question of whether `packages/ui`'s stateful children should _become_ custom elements — a
much larger change, affecting rendered DOM and every visual baseline — was a follow-on question and is
answered in this amendment's closing section: declined.

### Consequences for testing

`:state()` cannot be verified in jsdom, and the failure mode is silent. Verified against jsdom 29.0.1:
`ElementInternals.states` is absent (`'states' in internals` → `false`), and
`el.matches(':state(open)')` returns **`false` rather than throwing** — so an assertion "migrated"
from `data-state` to `:state()` passes whether or not the migration works.

The testing split, which future work should follow:

- **Unit (jsdom):** assert `CompoundHostElement.hasCustomState(name)` — the element's own record of
  what it set, which nothing outside can write. This is also where the forgery test lives: writing
  `data-checked` from consumer code must not change it, and `getAttributeNames()` must show no
  `data-*` state mirror crept back in.
- **E2E (real Chromium):** assert `el.matches(':state(name))` and a computed style, inside the page —
  the only place the engine's own behavior can be checked. This repository has no such test yet:
  `pnpm check:gallery` (`scripts/check-gallery.mjs`) renders the gallery in Chromium but asserts no
  custom state. Write one as a `*.browser.test.ts` beside the element (see
  `packages/ui/src/checkbox.browser.test.ts`), and use `matches()` rather than a Playwright
  `:state()` locator so the check exercises the browser's selector engine, not Playwright's CSS
  parser.

### Not affected

The validity seam from the previous amendment is untouched: `data-invalid` remains **the** authored
styling channel for consumer-declared validity, and `:state(invalid)` was already considered and
rejected there. Nothing in this amendment revisits that. `aria-*` likewise stays what it always was —
emitted for assistive tech, never styled against — and note that a custom state is invisible to
axe-core, Playwright and every AT, which is precisely why the ARIA attribute is kept alongside.

### Going further — making those plain children custom elements — is declined

- Decided: 2026-08-04. **Declined, not deferred.**
- This changes no part of the contract above. It closes the one question the boundary section left
  open, so that the split recorded there is answered rather than merely unfinished.

The obvious follow-on: if `:state()` is the unforgeable channel, should `packages/ui`'s
plain templated children _become_ custom elements so that it can reach them? No. The reason is not
that the change is expensive, though it is; it is that the change would trade a defect nobody has
hit for one this repo's verification stack can never see past.

**Its own precondition is unmet.** Going further requires "a concrete forcing reason (a real
forgery-caused bug report, or a security review finding)". There is neither.

**The cost is architectural, and it lands on live work.** It means registered custom elements — with
their lifecycle, their three hand-maintained registration lists, and their per-element testing
overhead — in place of plain templated nodes across roughly seven `packages/ui` factories. Because
it changes rendered DOM structure it also invalidates every visual baseline, on top of the baselines that already drift.

**The decisive argument is a measurement of the verification stack.** That a custom state is
invisible to axe-core, to Playwright's locators and to every AT was already known — the previous
section says so. The measurement (2026-08-04) shows _why_, and that changes the calculus:
Playwright's role engine is a DOM-based ARIA reimplementation injected into the page, not a CDP
accessibility-tree query. Chromium's own accessibility tree honours `ElementInternals` reflection
perfectly; Playwright does not see it at all. **The blindness is Playwright's design, not a platform
gap — so it will not close on a Baseline milestone.** The finding was measured against Playwright
1.58.2 / Chromium 145.0.7632.6. It is recorded here as prose only: this repository has no test that
pins it, so it can go stale unnoticed.

Going further would therefore manufacture custom elements _for the express purpose of_ moving
per-child state off a channel the verification stack can read and onto one it permanently cannot,
blinding the checks the conformance work rests on: `pnpm check:gallery`'s axe scans and its
rendered target-size, forced-colors focus and text-spacing passes, which find elements by their DOM
role and attributes.

The asymmetry with the `:state()` migration is the crux, not a detail: **its elements were already
custom elements.** `:state()` cost nothing in verification terms there, because the dual channel keeps
their role and their ARIA state on readable DOM attributes. This would be the opposite trade —
forgery-resistance bought with verification blindness.

**The residual risk is real, but it is not new, and it is smallest exactly where the change would
apply.** The whole DOM has always been forgeable from consumer code. More to the point, the nodes in
question live in `packages/ui`'s styled factories — the _reference_ layer over headless primitives
that ship zero styling (see "Context"). A consumer who wants to forge `data-selected` on a templated
`<button>` is already free to replace that template wholesale.

#### What would reopen this

New evidence, and specifically one of:

- a real bug report in which forged `data-*` on a plain child caused user-visible incorrect
  behaviour — an actual report, not a constructed hypothetical;
- a security-review finding that names this vector;
- a complaint from a published consumer, where the forgery is not self-inflicted.

Two things are explicitly **not** sufficient, named here so this is not reopened on taste:

- **Baseline status changing.** `:state()` is already Baseline `newly` (2024-05-17); availability
  was never the blocker, and no further tier would make an internals-only state readable by the
  tools above.
- **"Playwright might fix `getByRole()`."** The measurement shows this is not a platform gap. No test
  in this repository would notice if the behaviour changed, so re-measure before relying on it
  either way.
