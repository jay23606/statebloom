# ADR-0011: StateBloom's Baseline support floor, and the expiry ledger for `newly` fallbacks

- Status: Accepted
- Date: 2026-08-03
- Scope: web-standards conformance. The rule that every adopted `newly` feature ships behind
  `@supports` or a capability check needs a statement of which browsers StateBloom supports and a
  schedule for deleting each fallback once it stops being needed.
- Related: the project's web-standards conformance audit (the durable audit record, which cites
  this ADR rather than restating its rule), the `:state()` adoption (the worked case decided by this
  ADR), the OSS release (for whose adopters a declared floor is the thing to read), ADR-0008 (`data-*`
  state-exposure contract — the mechanism `:state()` replaces for custom elements), the host project's rules (the
  adjudication-ledger pattern this reuses).
- Amended: 2026-08-04 — see "Amendment: the one case where the fallback IS
  the defect" at the end of this document. It adds one narrow, tested exception to §2 and
  changes nothing else; §1's floor and §3's expiry arithmetic stand as written.
- Amended: 2026-12-22 — see "Amendment: `hidden="until-found"` on the accordion panel" at the end of
  this document. It adds one named exception to §6 and changes nothing else.
- Supersedes nothing.

> **One-line rule.** StateBloom targets Baseline **`widely`**. A Baseline **`newly`** feature may be
> adopted only behind an `@supports`/capability check **and** a row in
> `scripts/statebloom-guards/baseline-fallback-expiries.tsv` recording the date the fallback is deleted — which is
> deterministically the feature's `baseline.low_date + 30 months`, the date it becomes `widely`.
> Baseline `limited` features are not adopted, with one named exception (the 2026-12-22 amendment).

## Context

The web-standards conformance audit of StateBloom produced a set of platform-feature adoptions. Its rule
requires an `@supports` or capability-check fallback for any adopted feature that is Baseline `newly`
rather than `widely`. That criterion is
right — a `newly` feature is by definition unavailable in browsers users still have — but it is
open-ended in two ways that get worse with every adoption that satisfies it:

1. **Nothing schedules the scaffolding for removal.** Each `newly` adoption adds a fallback path
   that is correct on the day it lands and dead weight some months later, with no record of when
   "later" is. Fallbacks accrete; nothing subtracts them. This is the same failure shape as an
   unreviewed dependency exception, and the repo already knows the answer to it (the host project's rules).
2. **There is no statement of which browsers StateBloom supports.** An OSS adopter has nothing
   to read before depending on the library, and a contributor has nothing to check a proposed
   adoption against. "Is this feature OK to use?" is otherwise answered case by case, from memory, in
   issue threads.

Pre-release is the cheap moment to fix the first of these. StateBloom has no published consumers — the
OSS release follows the conformance work — so declaring a floor breaks nobody's
expectations, and the pre-release stance already deletes mechanisms rather than deprecating them.

**Note precisely what being pre-release does and does not buy.** It removes _our_ migration burden.
It does not change _end users'_ browsers. So the `@supports` obligation is unaffected — a `newly`
feature still needs its fallback on the day it ships. What this ADR adds is an **expiry**: the
fallback is deleted on a known date instead of living forever.

## Decision

### 1. The support floor is Baseline `widely`

StateBloom targets **Baseline `widely`**: the WebDX interoperability tier a feature reaches 30 months
after it became available in all of Chrome/Edge, Firefox and Safari. A `widely` feature is adopted
directly, with no fallback and no ledger row. This is the floor an adopter can rely on and the
default answer to "may I use this?".

### 2. `newly` is permitted, but only with a fallback _and_ a recorded expiry

A Baseline `newly` feature may be adopted when both of the following hold:

- it ships behind an `@supports` rule or an equivalent runtime capability check, with the
  pre-existing behavior as the fallback path; **and**
- it has a row in `scripts/statebloom-guards/baseline-fallback-expiries.tsv` naming the feature, its
  verified `baseline.low_date`, its computed expiry, the source file holding the fallback (every
  file, separated by `|`, when it spans several), and
  exactly what gets deleted when the expiry arrives.

Either half without the other is not permitted. A fallback with no row is the accretion this ADR
exists to stop; a row with no fallback claims a scaffold that does not exist.

### 3. The expiry is `baseline.low_date + 30 months`, and it is a deletion date

A feature's expiry is **deterministic**, not a judgment call: Baseline defines `widely` as 30 months
after `baseline.low_date`, so

```
expiry = baseline.low_date + 30 months
```

with no discretion and nothing to negotiate. On that date the feature is `widely` by this ADR's own
floor, so **the fallback is deleted** — not deprecated, not kept behind a flag, not left in place
"just in case". The gate in §5 recomputes this arithmetic from the recorded `low_date` and fails if
the two disagree, so a mis-copied date cannot buy a longer deferral.

Deleting the fallback is a normal, small piece of work owned by the issue named in the row. If the
feature's real-world availability turns out to be worse than Baseline claims on the expiry date,
that is a new adjudication with fresh evidence — re-verify per §4 and record the new dates — not a
reason to silently leave the row in place.

### 4. Baseline status is verified, never recalled

Every Baseline claim in StateBloom is asserted from a source at the time it is written:

- **Spec tier** — [The Website Specification](https://specification.website)
  (`required` / `recommended` / `optional` / `avoid`).
- **Interop tier** — the W3C WebDX Baseline dataset:

  ```bash
  curl -s https://api.webstatus.dev/v1/features/<id> | jq .baseline
  ```

  which returns the tier and, for `newly`, the `low_date` the expiry is computed from.

**Never assert a feature's Baseline status from memory.** This is not boilerplate caution: this
method reversed several of the audit's own early recommendations. `@scope` looked like
a 2024 feature and is in fact `newly` since 2025-12-12 with weak WPT stable scores in every engine;
several candidates that read as safe turned out to be `limited` and were demoted to watch-only;
two claims in the audit ("StateBloom has no CSP", "target size is unhandled") were refuted outright.
The record of each is in the web-standards conformance audit. Repeat the check for
every new claim — including when re-checking a feature this ADR has already classified.

### 5. Where expiries are recorded, and what enforces them

The ledger is **`scripts/statebloom-guards/baseline-fallback-expiries.tsv`**, tab-separated, with its
format and rules documented in a comment header in the file itself: a deferral paired with evidence
and a date, so that a finding always has an action and an expiry forces the deferral to be revisited
instead of forgotten.

`node scripts/statebloom-guards/baseline-expiries.mjs` (`pnpm run check:baseline-expiries` in the
StateBloom repository, where CI runs it) enforces it, offline and dependency-free:

- a row past its expiry **fails** — the feature is `widely`, so delete the fallback and the row;
- a recorded expiry that is not exactly `low_date + 30 months` **fails**, so the arithmetic in §3
  cannot be fudged;
- a row whose fallback file no longer exists **fails**, so the ledger cannot name scaffolding that
  is gone;
- a malformed row is a hard error, never a skipped line, so a typo cannot read as "no deferral
  recorded";
- active rows **print on every run**, including green ones — a green gate still states what
  scaffolding is outstanding;
- a missing ledger file **fails**; an empty one (zero rows) passes and says so.

An empty ledger is the goal state, not evidence the gate is unused.

### 6. `limited` is not adopted

Baseline `limited` features are not used in shipping code under any fallback arrangement. They stay
on a watch-list, each with an explicit re-check trigger. The one exception is named in "Amendment:
`hidden="until-found"` on the accordion panel" below.

## The worked example — `:state()`

`:state()` (custom element states) is the first `newly` adoption and the case that motivated
the rule. Verified 2026-08-03 via `curl -s https://api.webstatus.dev/v1/features/state | jq .baseline`:

| Field            | Value                                   |
| ---------------- | --------------------------------------- |
| Baseline tier    | `newly`                                 |
| `low_date`       | 2024-05-17                              |
| Reaches `widely` | **2026-11-17** (`low_date` + 30 months) |

So: `:state()` is **not** `widely` today (2026-08-03), and §2 applies to it in full — if `:state()` ships,
it ships behind a capability check with the ADR-0008 `data-*` attributes as the fallback
path, **and** it adds a row to `scripts/statebloom-guards/baseline-fallback-expiries.tsv` with expiry `2026-11-17`.

What this ADR deliberately does **not** decide is whether the `:state()` adoption ships a fallback at
all. That is the adoption's call, and this ADR gives it the two facts the call needs: the fallback would be deletable on
2026-11-17, and the OSS release follows this work — so it is entirely
possible the scaffolding is removable _before_ StateBloom's first public release, which changes the
cost/benefit of building it. The jsdom hazard recorded against the `:state()` adoption — jsdom 29 has no
`ElementInternals.states` and returns false rather than throwing when asked to match a custom state,
so a migrated assertion silently false-passes — is a testing constraint on that adoption, not an
input to this ADR's rule.

The ledger ships with **zero rows**, because nothing has adopted a `newly` feature with a fallback. The `:state()` adoption would write the first row
if it elected to ship a fallback.

## Re-evaluation of the deferred candidates against this floor

The conformance audit's watch-list deferred two `newly` candidates on the grounds that they were "too new" — a
judgment made without a declared floor to measure against. Both are re-evaluated here against §1,
with the arithmetic shown. Both verdicts **stand**, but they are stated verdicts with dates
rather than an unclassified vibe.

| Candidate          | Feature id       | Tier    | `low_date` | Reaches `widely` | Verdict against §1 |
| ------------------ | ---------------- | ------- | ---------- | ---------------- | ------------------ |
| `field-sizing`     | `field-sizing`   | `newly` | 2026-06-16 | **2028-12-16**   | **Deferred**       |
| `contrast-color()` | `contrast-color` | `newly` | 2026-04-10 | **2028-10-10**   | **Deferred**       |

(Verified 2026-08-03 against `api.webstatus.dev/v1/features/<id>`, per §4.)

- **`field-sizing` — deferred.** It is `newly`, so §2 permits adoption only behind a fallback with a
  ledger row expiring **2028-12-16**. That is roughly two years and four months of scaffolding to
  carry for an ergonomic auto-sizing convenience with a working status-quo (explicit sizing) and no
  correctness, accessibility, or standards-conformance argument behind it. The floor makes the trade
  explicit and the answer is no: the cost is the fallback's whole 28-month lifetime, and the benefit
  is polish. **Re-evaluate on 2028-12-16**, when it is `widely` and adoptable with no fallback and no
  row at all.
- **`contrast-color()` — deferred.** Same arithmetic, expiring **2028-10-10**. It has an additional
  reason independent of Baseline: StateBloom's contrast guarantee is already _proved_, not assumed —
  the per-theme contrast tables that `scripts/gen-ui-tokens.mjs` computes from the tokens, kept
  current by `pnpm check:generated`, verify every token pair statically. `contrast-color()` would move a decision the
  gate can currently check at build time into the browser at paint time, where the gate cannot see
  it. So the ledger cost buys a _weaker_ verification story. **Re-evaluate on 2028-10-10**, and even
  then only alongside the question of what proves contrast if the computation moves into CSS.

Neither is re-litigated here from scratch — the watch-list evidence stands. Both have a recorded verdict and a dated re-evaluation trigger, rather than sitting
unclassified. This ADR is the authority for the _rule_ they are measured against.

## Consequences

Positive:

- There is one statement of which browsers StateBloom supports, in a stable place, for adopters
  and for every future "may I use this?" question.
- `newly` scaffolding has a deletion date rather than an indefinite life, and a gate that produces
  the work on that date instead of relying on somebody remembering.
- The expiry is arithmetic, not judgment, so it cannot be quietly extended — and the gate checks the
  arithmetic against the recorded `low_date`.
- The verification method is written down, which matters more than it looks: the conformance audit's own early
  recommendations were reversed by it several times.

Tradeoffs:

- Adopting a `newly` feature costs a ledger row and a scheduled deletion, not just an `@supports`
  block. That friction is the point — it makes the multi-year cost of the fallback visible at the
  moment of the decision, which is exactly what killed `field-sizing` above.
- A row's expiry can arrive at an inconvenient moment and turn `check-fast` red. The remedy is
  small and always available (delete the fallback and the row, or re-adjudicate with fresh evidence),
  which is the same trade `audit-exceptions.tsv` makes deliberately (the host project's rules).
- Baseline is a proxy for real-world availability, not a measurement of it. A team with unusual
  browser-share obligations would need a different floor; this ADR states StateBloom's, so at least the
  proxy is explicit and dated rather than implied.

## Rejected alternatives

- **No declared floor — keep deciding per feature.** Rejected: that leaves the open-ended
  rule above. It gives adopters nothing to read, gives contributors nothing to check against, and lets
  every fallback live forever because no date was ever attached to it.
- **A floor of `newly` (adopt as soon as a feature is Baseline `newly`, no fallback).** Rejected: it
  reads as "modern" but simply breaks users. `newly` means all engines _just_ got it; every user on
  a browser older than the newest release loses the feature with no fallback path. The pre-release
  stance removes _our_ migration burden, not _users'_ browsers.
- **Per-feature expiry dates chosen case by case ("revisit in a year").** Rejected: a negotiable date
  is a date that gets renegotiated. `low_date + 30 months` is the definition of `widely`, so tying
  the expiry to it makes the removal date the same fact as the adoption criterion, and lets the gate
  check it.
- **A separate ledger format, or recording expiries in the ADR prose itself.** Rejected: prose is not
  enforceable and this ADR would need editing for every adoption. The `.tsv`-plus-gate shape is the
  established repo pattern for exactly this (the host project's rules), so it inherits the properties that
  pattern already proved — expiry, hard failure, printed-on-green, malformed-is-an-error.
- **Deprecate-and-keep instead of delete at expiry.** Rejected: it recreates the accretion in a
  different spelling. It also contradicts the recorded pre-release stance, which deletes
  replaced mechanisms rather than keeping deprecated mirrors — the `data-*` attributes that `:state()` replaces
  being the worked case.

---

## Amendment: the one case where the fallback IS the defect

- Added: 2026-08-04
- Context: the worked example above, decided
- Scope: a narrow, named exception to §2. §1, §3, §4, §5 and §6 are unchanged.

### Why this amendment exists

The body of this ADR set out `:state()` as its worked example and deliberately left one thing open:
"What this ADR deliberately does **not** decide is whether the `:state()` adoption ships a fallback at all." The adoption
ships none, and that lands outside what §2 permits, so it is recorded here rather than left as
an undocumented one-off.

§2 requires a `newly` feature to ship "with the pre-existing behavior as the fallback path". Applied
literally to `:state()`, the pre-existing behavior is the ADR-0008 `data-*` state attribute — and a
`data-*` fallback **reopens the exact defect the adoption exists to close**. The whole point of
moving state to `ElementInternals.states` is that an attribute is forgeable: if the compiled CSS
keeps `:is(:state(selected), [data-selected])`, a consumer setting `data-selected` on an unselected
option still triggers the selected styling. A fallback that restores the defect is not a fallback; it
is the bug with an `@supports` wrapper around it.

### Decision

**A Baseline `newly` feature may ship with no fallback, and therefore no ledger row, when the
fallback would itself reinstate the specific defect the adoption exists to fix.** The `:state()`
adoption is the first and currently only case. It ships `:state()` with a bare `&:state(x)` compiled selector — no `:is()`,
no `[data-*]` companion, no `@supports` branch — and `scripts/statebloom-guards/baseline-fallback-expiries.tsv` gains
**no row**, because nothing ships that needs deleting later. The ledger therefore remains at zero
rows after the `:state()` adoption, which is a correct reading, not an omission.

What makes this acceptable rather than merely convenient, in the terms §2 already cares about:

1. **The exposed population is negligible.** `:state()` has been in all of Chrome/Edge/Firefox and
   Safari since 2024-05-17 — over two years before this migration. StateBloom has no published
   consumers (the first public release follows this work), so the users who lack support today round to zero.
2. **Degradation is partial, not broken.** An engine without `:state()` loses only the _painted_
   custom-state affordance. Native pseudo-classes (`:hover`, `:focus-visible`, real `:disabled`),
   keyboard interaction, form participation and ARIA semantics are all untouched — including,
   critically, `aria-disabled`/`aria-checked`/`aria-selected`, so assistive technology loses nothing
   at all. The control works; it does not glow.
3. **This does not weaken §2's purpose.** §2 exists to stop a `newly` adoption silently breaking
   users and to stop fallbacks accreting unscheduled. Here there is no scaffolding to schedule, and
   the alternative to "no fallback" is not "a safer fallback" — it is "do not adopt", which leaves
   the forgery hole open indefinitely.

### The bar for reusing this exception

Citing the `:state()` precedent is **not** sufficient. A future adoption qualifies only if it can show that
its own pre-existing behavior, kept as a fallback path, would reinstate the specific defect that
adoption exists to fix — the argument made from scratch, for that feature. "The fallback is
inconvenient", "the feature is nearly `widely`", or "the population is small" are **not** this
exception; on their own they are §2 applying normally, and §2 wins.

An adoption invoking this exception must also state, as the `:state()` adoption does, what an unsupported engine
actually loses — point 2 above is load-bearing. If the answer is "the component stops working" or
"assistive technology loses the semantic" rather than "it does not paint a visual affordance", the
exception does not apply regardless of how good the forgery argument is.

### What did not change

The worked example above stands as written, including its verified Baseline table and the
2026-11-17 `widely` date. §3's arithmetic is untouched — it simply has nothing to compute for `:state()`,
since no fallback exists to expire. `field-sizing` and `contrast-color()` remain deferred on §1
grounds, unaffected by this amendment: neither is a case where a fallback would recreate a defect.

---

## Amendment: `hidden="until-found"` on the accordion panel

- Added: 2026-12-22
- Context: #389
- Scope: one named exception to §6. §1 to §5 and the amendment above are unchanged.

### Decision

**The accordion panel (`packages/view/src/accordion.ts`) keeps `hidden="until-found"` although Baseline
lists the feature as `limited`.** No other `limited` feature is covered, and neither is another use of
this one.

Verified 2026-12-22 with
`curl -s https://api.webstatus.dev/v1/features/hidden-until-found | jq .baseline`, which returns
`{"status": "limited"}` and no `low_date`. Chrome and Edge have it since 102 and Firefox since 148.
Safari has had it since 26.2, but the compatibility data marks that as partial, because find-in-page
reveals a match without scrolling to it
([WebKit bug 304174](https://bugs.webkit.org/show_bug.cgi?id=304174)).

The exception rests on two facts, both needed:

1. **It is a progressive enhancement.** The accordion works the same without it: a capability check
   (`onbeforematch`) selects a plain `hidden` with `display: none`, which takes a collapsed panel out
   of paint, the accessibility tree and the Tab order. Its trigger opens and closes it as before.
2. **An unsupported engine loses only the enhancement.** Find-in-page does not reach the text of a
   collapsed panel, which is how any `display: none` content behaves. In Safari 26.2 and later the
   match is revealed and may need scrolling to.

### The ledger has no row

A row needs a `low_date`, and a `limited` feature has none, so the fallback has no computable deletion
date. The watch-list entry below takes the row's place until there is one.

| Watch-list entry | Feature id           | Tier      | Used in                          | Re-check when                                                        |
| ---------------- | -------------------- | --------- | -------------------------------- | -------------------------------------------------------------------- |
| `until-found`    | `hidden-until-found` | `limited` | `packages/view/src/accordion.ts` | WebKit bug 304174 is resolved, or the feature is no longer `limited` |

When the feature becomes `newly`, §2 applies normally: add the ledger row with the expiry §3 computes,
and delete this entry.

### The bar for another exception

§6 stands for every other `limited` feature. This amendment is not a precedent to cite: another
exception needs its own owner decision and its own amendment here, with the verified status, what an
unsupported engine loses, and a re-check trigger.
