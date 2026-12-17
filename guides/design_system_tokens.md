# Design System — Token Implementation Record

> **Intent:** [`design_system_authoring.md`](./design_system_authoring.md) — read it first for the naming
> spine (§1) and CSS substrate (§2). This document is the concrete record: real token names, real values,
> real file locations.

Where the authoring guide describes the `@theme` bridge and the OKLCH palette, this document lists the exact
tokens, the files they live in, and their values.

## Where tokens live (two homes, by whether they vary per theme)

| Kind                     | Varies per theme? | Home                                            | Applied by                                                                                                                                             |
| ------------------------ | ----------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Color + radius**       | Yes               | the host app's `themes/*.ts` (`ThemeVariables`) | Generated into `themes/themes.css` (`scripts/gen-theme-css.ts`) as `:root[data-theme='<id>']` rules; `applyTheme()` only sets `data-theme` on `<html>` |
| **Typography + spacing** | No                | `@theme` block in the host app's `index.css`    | Declared once, statically; Tailwind emits them into its `theme` cascade layer                                                                          |

**Why two homes.** Color tokens vary per theme and are switched at runtime (a generated `themes.css` keyed on
`<html data-theme>`), which is structurally unlike Tailwind v4's static `@theme`. Typography and spacing do
**not** vary per theme; routing them through the per-theme swap would force every theme object to carry
identical values, invite accidental per-theme forks, and add redundant per-theme declarations. So static tokens
are declared **once** in `@theme`, and only theme-varying tokens live in `ThemeVariables`.

### A third home, for the packaged starting-point theme (`@statebloom/ui`)

The two homes above are **the host app's** tokens. `@statebloom/ui` ships its own minimal starting-point
theme for standalone adopters, with a different ownership shape worth knowing before you edit it:

| File                      | Role                                                                                                                                                       |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/ui/tokens.json` | **Hand-edited.** A [DTCG 2025.10](https://www.designtokens.org/TR/2025.10/format/) artifact — tool-neutral, portable, and exported in the package tarball. |
| `packages/ui/tokens.css`  | **Hand-edited** companion with the same tokens as CSS. Exported by the package. No generator writes it and no check compares it with `tokens.json`.        |

A token change edits `tokens.json` and `tokens.css` in the same commit. The naming and emission rules
below describe how `tokens.css` is laid out, and they are kept by hand.

**Naming.** A token's CSS name is its path segments joined by `-`: `accent.soft-border` →
`--accent-soft-border`. Two documented modifiers, both recorded as `$extensions` in the artifact: a
group with `prefix: false` contributes no segment (used by `structural`, whose members are
`--app-bg`, `--surface`, … with no shared prefix), and a token named `DEFAULT` elides its own
segment (`destructive.DEFAULT` → `--color-destructive`). `tokens.css` is written by hand, so its
names are chosen to follow these rules; nothing derives them.

**Emission.** `tokens.css` has three blocks, written by hand to match `tokens.json`: `:root` (every
token with `rootVar !== false`, as a fully resolved literal), `@theme inline` (colours with
`bridge !== false`), and a plain `@theme` (shadows — theme-independent literals, so not routed
through a runtime swap).

**One rule that looks like a tidy-up but is not.** Aliases resolve to **literals** in `:root`, not
`var()`. `--focus-ring` aliases `{accent.strong}` and the two values are byte-identical, so
emitting `--focus-ring: var(--accent-strong)` looks equivalent — it is not. It would mean an
adopter overriding `--accent-strong` silently starts moving the focus ring too. The bridge is the
opposite case: `--color-destructive: var(--danger-strong)` is correct, because `destructive` is
`rootVar: false` and has no custom property of its own to point at. The rule when editing
`tokens.css` is "point at whichever `:root` variable actually exists".

Adopter-facing documentation: `packages/ui/README.md` § Design tokens.
For the recipe an adopter follows to override these tokens (which of the 84
`packages/ui/styles.css` theme properties to redeclare, and why the rest stay inherited), see
`design_system_custom_theme_recipe.md`.

## The token↔utility bridge (`@theme`)

`index.css` declares two `@theme` blocks:

- **`@theme inline { … }`** — the **color bridge**. Each runtime-swappable color property gets a `--color-<name>`
  entry pointing at it: `--color-accent-strong: var(--accent-strong)`. `inline` is load-bearing — it compiles
  `bg-accent-strong` to `background-color: var(--accent-strong)` **directly**, so a runtime theme switch (which
  rewrites `--accent-strong` on `<html>`) is followed instantly. A non-inline block would freeze the value. This is
  the same pattern shadcn/ui uses for its light/dark variables.
- **`@theme { … }`** — the **static scale** (typography + spacing), literal values, no indirection.

**Token name is the utility name** (north star §2.1): `--color-success-soft` → `bg-success-soft` /
`text-success-soft`; `--text-lg` → `text-lg`; `--spacing` → `p-2` / `gap-4`; `--font-weight-semibold` →
`font-semibold`. Utilities are generated on demand (Tailwind v4 JIT).

Every color key is bridged **verbatim**, with no key renamed, so the arbitrary-value form
`bg-[color:var(--accent-strong)]` and the bridged utility `bg-accent-strong` both resolve to the same property.
Radius tokens (`--radius-md/-lg`) are intentionally **not** bridged: that would clobber Tailwind's built-in
`rounded-md`.

## Color tokens — OKLCH

All color tokens are authored in **OKLCH** (north star §2.2), in every theme. Translucent overlays stay `rgba()`
(alpha, intentionally black-based); radius stays `px`.

**Converting a hex value:** use the Björn Ottosson / CSS Color 4 reference transform (gamma-expand sRGB → linear
→ LMS → OKLab → OKLCH), rounded to L 4dp / C 4dp / H 2dp. The round-trip error is well under 1/255 per channel,
so the converted color is visually identical to the hex. Spot-check anchors: `#ffffff → oklch(1 0 0)`,
`#000000 → oklch(0 0 0)`, `#ff0000 → oklch(0.628 0.2577 29.23)`.

### Migrating to a 12-step tonal ramp (ADR-0009) — read this before adding a new color token

Each tone has a **12-step OKLCH ramp**: `--{tone}-1` … `--{tone}-12` plus a paired `--{tone}-contrast`
foreground, on a lightness ladder shared by every tone. The ramp steps are declared per theme in the generated
`themes/themes.css` on `:root[data-theme]`. The ramp replaces the 3-slot-per-tone model
(`-soft`/`-strong`/`-contrast` etc.), which an external design review traced several symptoms back to
(dark-mode over-saturation, missing `success`/`warning` solid fills, no formalized ≥3:1 interactive border).

- **Why 12 steps:** each interactive state gets its own rung with its own contrast guarantee (three
  background weights for resting, hover and pressed; a decorative and a ≥3:1 interactive border; a
  solid fill and its hover; body and emphasis text; two static backgrounds). Twelve also matches
  Radix Colors' scale. Every tone carries the same 12 roles in the same order.
- **The living reference** — full per-tone OKLCH values for the StateBloom default and the host app calm
  palettes, the Catppuccin re-derivation strategy, the old-name → ramp-step migration map, and the
  per-step contrast verification checklist — is
  the tonal-ramp reference (plus the
  companion `design_system_catppuccin_ramp_generator.md`).

**The 3-slot names are an alias layer over the ramp.** `index.css` declares each old name as a `var()` onto a
ramp step (`--accent-soft: var(--accent-3)`, `--accent-strong: var(--accent-9)`, `--hyperlink:
var(--accent-11)`, …), so a theme switch re-points the ramp steps and every old name follows with no component
rewrites. The alias rule is a plain, unlayered `:root` rule, outside the `@layer` scheme below, so no layered
rule can shadow an alias. `{tone}-contrast` is not aliased where it already exists as a `ThemeVariables` key
(`accent`, `danger`, `info`, `neutral`): `themes.css` declares the theme's own literal for it. The 3-slot
names remain usable, and the `@theme inline` bridge below exposes them as utilities.

## Typography scale (static `@theme`, `index.css`)

Sizes match Tailwind's default scale, so existing `text-*` consumers do not reflow. What the scale owns is the
extended range (a `2xs` micro step; `4xl`/`5xl` display steps Tailwind lacks) and app-tuned, calmer
line-heights (tighter as size grows so a heading reads as one unit; roomier for body).

| Token         | Size      | Line-height          | Computed px @16 | Use                            |
| ------------- | --------- | -------------------- | --------------- | ------------------------------ |
| `--text-2xs`  | 0.6875rem | `calc(1 / 0.6875)`   | 16              | micro labels, dense table meta |
| `--text-xs`   | 0.75rem   | `calc(1 / 0.75)`     | 16              | captions, secondary            |
| `--text-sm`   | 0.875rem  | `calc(1.25 / 0.875)` | 20              | dense UI default, table cells  |
| `--text-base` | 1rem      | `calc(1.5 / 1)`      | 24              | body                           |
| `--text-lg`   | 1.125rem  | `calc(1.6 / 1.125)`  | 25.6            | section titles                 |
| `--text-xl`   | 1.25rem   | `calc(1.7 / 1.25)`   | 27.2            |                                |
| `--text-2xl`  | 1.5rem    | `calc(1.95 / 1.5)`   | 31.2            |                                |
| `--text-3xl`  | 1.875rem  | `calc(2.15 / 1.875)` | 34.4            |                                |
| `--text-4xl`  | 2.25rem   | `calc(2.4 / 2.25)`   | 38.4            | display                        |
| `--text-5xl`  | 3rem      | `1.05`               | 50.4            | display                        |

**Weights** (`font-normal/medium/semibold/bold` → 400/500/600/700): standard static instances so Source Sans 3
renders crisply; calm hierarchy comes from restrained **use** — prefer `medium`/`semibold` over `bold`.
**Leading tokens** (`leading-tight/snug/normal/relaxed` → 1.2/1.35/1.5/1.65) for explicit vertical rhythm.

### Converging the app and island typography ramps

`packages/ui/styles.css` (the `@statebloom/ui` no-build island stylesheet, generated from
`styles.entry.css`) publishes `--text-*`/`--text-*--line-height` under the **same names** as this
app's `@theme` block, and both surfaces publish one typography scale:

- This app's `--text-*--line-height` values are unitless `calc(a / b)` ratios (table above).
- `styles.entry.css` overrides only `lg` and `xl` with this app's authored values. `xs`, `sm`, and
  `base` already equal Tailwind's stock values, and the remaining steps have no Tailwind-stock
  counterpart to reconcile.

**Unitless, not `rem`.** A `rem` line-height inherits into a descendant as a fixed length, while a
unitless value re-resolves per element against that element's own font-size, the behavior Tailwind
itself relies on (its `tailwindcss/theme.css` scale is unitless). `calc()` (not a rounded decimal)
preserves full float precision on ratios that don't terminate, e.g. `1 / 0.6875` = 1.4545…, matching
Tailwind's own authoring convention.

Tailwind v4 emits `text-<size>` utilities with font-size and line-height set together
(`font-size: var(--text-X); line-height: var(--tw-leading, var(--text-X--line-height));` —
`packages/ui/styles.css`), so the ratio always resolves against its own paired size. **A hand-written
rule that sets `font-size: var(--text-X)` must also set `line-height: var(--text-X--line-height)`.**
Without it, the element inherits its ancestor's unitless ratio and re-resolves it against its own
smaller or larger font-size. `index.css`'s `[data-vlist] [role='columnheader']` rule is an example of
the paired declaration.

**Which tokens converge, and why only two.** Tailwind v4's stock `xs` (`calc(1/0.75)`), `sm`
(`calc(1.25/0.875)`), and `base` (`calc(1.5/1)`) equal this app's authored values. `lg` (stock
`calc(1.75/1.125)` = 1.556 vs. this app's `calc(1.6/1.125)` = 1.422) and `xl` (stock
`calc(1.75/1.25)` = 1.40 vs. this app's `calc(1.7/1.25)` = 1.36) differ, both authored tighter here,
consistent with the "larger text, tighter leading" rule the rest of this ramp follows.
`styles.entry.css` carries a minimal `@theme` override for exactly those two tokens, not the full app
ramp: `2xs`/`2xl`/`3xl`/`4xl`/`5xl` have no Tailwind-stock counterpart to reconcile with, and
declaring them would publish surface (a factory would then need `text-2xl` etc. to exist as an island
utility) that nothing uses. Tailwind v4 tree-shakes `@theme` to what the compiled utilities
reference, so an unused override costs nothing at build time, but it is still review and
documentation surface, which is the cost the two-token override avoids.

**`--text-2xs` stays app-only, not published to the island.** Its ratio (`1 / 0.6875` ≈ 1.4545) is
looser than `--text-xs`'s (1.333), which reads like a "larger is tighter" violation but is intended:
`--text-2xs` and `--text-xs` share the identical `1rem`/16px line box by design (dense table row
rhythm needs one fixed row height regardless of which of the two sizes a cell uses), so its ratio is
whatever `1 / 0.6875` computes to, not an independently chosen number. Do not tighten it to look
monotonic: that would break the shared line box it exists for. It is not added to the island scale:
it is a dense-table device with no established use outside this app's own table rendering, and the
same reasoning as the `lg`/`xl` minimal override applies: publish a token only when something needs
it as an island utility.

**Adopter overrides win.** The island declares its theme block as
`@layer theme { :where(:root), :where(:host) { … } }`, so an adopter's own `@theme` value wins over
the island's in every load order. That is what makes publishing authored (not stock-Tailwind) `lg`/`xl`
values safe: an adopter's own `lg`/`xl` override still takes effect.

## Type roles

One named typography hierarchy for the shared form primitives (`input`/`combobox`/`slider`/`date-picker`/
`field`/`formClasses`) and the Card primitive's own docs/gallery. It is a **named convention over existing
classes**, not new type-scale tokens.

| Role    | Classes                                              | Use                         |
| ------- | ---------------------------------------------------- | --------------------------- |
| `label` | `text-sm font-semibold`                              | Form field labels           |
| `help`  | `text-xs` + `text-text-muted`                        | Field help/description text |
| `error` | `text-xs font-medium` + `text-destructive-soft-text` | Field validation error text |
| `title` | `text-base font-semibold`                            | Card title                  |
| `body`  | `text-sm` + `text-text-muted`                        | Card body text              |

`text-text-muted` is the muted-text utility (`--color-text-muted` → `--text-muted`, `index.css`);
`text-destructive-soft-text` is the danger/destructive soft-text utility (`--color-destructive-soft-text`,
shared with `danger-soft-text` per the D4 tone-alias policy below). Both are used by
the host app's input and card primitives and `packages/view/src/forms/field.ts`.

**No size tokens of its own.** The roles name the existing `text-sm`/`text-xs`/`text-base`,
`font-medium`/`font-semibold` and muted/danger text utilities as one convention.

Card is a generic container (no owned content typography); the `title`/`body` roles are a **documented
convention** for what consumers put inside it (see `card.ts`'s own doc-comment example and the gallery's
`mountCards()` demo), not rendering logic Card enforces itself.

## Spacing scale

`--spacing: 0.25rem` — a 4px base rhythm; `p-2 = 0.5rem`, `gap-4 = 1rem`, etc. all derive from it (Tailwind v4's
`calc(var(--spacing) * n)` model). Declared explicitly so the base rhythm is an owned decision. The `.layout-stack-md`
helper (`index.css`, `components` layer) is the section-level vertical-rhythm container.

## Density axis (compact / comfortable)

A single root attribute, `data-density`, is the whole density mechanism. Because Tailwind v4 emits **every** spacing
_and_ size utility as `calc(var(--spacing) * n)` (padding, gap, width, and control **heights** like the input's
`h-10`), re-pointing the one `--spacing` token rescales the entire UI's density from one place, with **no
per-primitive props**, so no primitive freezes a spacing guess into its API:

```css
/* index.css — comfortable (the default) inherits the @theme base; only compact overrides. */
:root[data-density='compact'] {
  --spacing: 0.2rem; /* 0.8× the 0.25rem comfortable base */
}
```

Scoped to **spacing only**: type sizes (`--text-*`), radii (`--radius-*`), and border widths are separate
tokens and stay put, so compact reads as _denser_, not _smaller-everything_. Primitives (button, input, table, tabs)
respond automatically because they consume Tailwind spacing/size utilities.

**One primitive opts out — `switch`.** Its `h-6` is exactly WCAG 2.2 SC 2.5.8's 24px floor, so it has zero
headroom to shrink, and flooring one axis alone distorts it rather than densifying it. It re-pins `--spacing` on its
own track (`[--spacing:0.25rem]`, one declaration; inheritance carries it to the thumb and the travel) and therefore
renders identically at both densities. The general criterion for exemption, the rejected alternatives (notably a
stack of `min-*` floors, which lands on the same rendering without ever saying so), and the test that enforces it
are in [`design_system_authoring.md` §5l](./design_system_authoring.md). The list is meant to stay very short:
adding to it is a design decision, not a styling fix.

**Plumbing** (mirrors the theme axis one-for-one):

- **State**: `src/lib/density.ts` (`DensityId`, `getSavedDensity`/`saveDensity`, the density localStorage key,
  default `comfortable`, `applyDensity`) + `src/lib/app-state/densityStore.ts` (the `densityState` signal + `setDensity`).
- **Pre-paint**: `public/theme-boot.js` sets `data-density` before the bundle parses, so a compact user never sees a
  one-frame comfortable→compact reflow (the same anti-FOUC posture as its `data-theme` attribute write).
- **Settings**: a Density dropdown in the preferences card (`SettingsViewElement`, wired by `mountSettingsView`).
- **Gallery**: `gallery.html?density=compact` pins the axis, mirroring `?theme=`; the visual-regression suite
  shoots both densities (`gallery-visual.spec.ts`).

**One non-CSS case — virtual-list row heights.** The headless virtual list (`packages/view/src/virtual-list.ts`)
sets each row's height + `translateY` from a fixed **JS pixel number**, which can't ride a CSS var. Those constants
flow through `scaleRowHeight()` (same 0.8× ratio, `COMPACT_SPACING_RATIO` — keep it in sync with the CSS above). It is
read at **mount** time, so an already-mounted grid picks up a density change on its next navigation/mount; the CSS
spacing/padding it contains updates instantly. In practice this is seamless because density is changed from the
Settings view, a separate route from every grid.

## Cascade layers

`index.css` declares `@layer tokens, base, primitives, app, overrides;` (north star §2.3). These are the design
system's **own** semantic layers, orthogonal to Tailwind's internal `theme/base/components/utilities` (declared by
`@import 'tailwindcss'`): `tokens` = the `@theme` custom properties (lowest); `primitives` = reusable StateBloom
component styles; `app` = app-specific styling; `overrides` = the escape hatch that wins without
`!important`. `primitives`, `app` and `overrides` carry no rules in `index.css`. The grid-state styles live in
Tailwind's `components` layer so utility classes keep overriding them.

## Semantic tone roles (D4)

The **generic-layer tone vocabulary is the industry norm** (north star §1): `neutral` / `info` / `success` /
`warning` / `destructive`.

- **`destructive`** is an **alias** over the `danger-*` family
  (`--color-destructive: var(--danger-strong)`, etc.): the market-normal spelling, with no color values of its
  own. `danger-*` stays for continuity with existing consumers. Per D4, `destructive`/`danger` are
  reserved for destructive **actions** (delete, revoke) and form validation — an affordance, **never** a
  status-of-work verdict.
- **`success`/`warning`** are bridged as-is.
- **`info` and `neutral`** are first-class OKLCH families (`--info-*`/`--neutral-*`) in every theme, not
  aliases. See "The `info` + `neutral` tone families" below for values and the naming-collision rule.
- **`attention` / `change`** are **the host app styled-layer additions** (theme-level, non-verdict emphasis), **not**
  renames of `danger-*`/`warning-*`, and are **not** in the generic token roles, per the north star's refinement of
  D4. They belong to the styled layer, not to these tokens.

## The `info` + `neutral` tone families

`info` and `neutral` complete the five industry-norm generic tones (design_system_authoring.md §1) alongside
`success`/`warning`/`destructive`. No other token maps to them: `accent` is a brand affordance, not an
informational tone, and the surface/border/text families are structural grays, not a status tone. Both are
perceptual OKLCH families with **their own values, not aliases**, in `ThemeVariables` and every theme object,
bridged verbatim through the `@theme inline` block, with a bare `--color-info`/`--color-neutral` alias to each
tone's `-strong` variant (the same one-word convention `accent`/`destructive` follow).

**Family shape — full 6 keys, mirroring `danger-*`** (`-contrast`, `-soft`, `-soft-border`, `-soft-text`, `-strong`,
`-strong-hover`), _not_ `success`/`warning`'s minimal 3-key shape. StateBloom primitives ship the full industry tone
set (§2.3), so each tone needs a solid `-strong` fill, its hover, and the light-on-strong `-contrast` pairing.

**Hue choices.**

- **`info` = hue 245 (azure/sky blue) in every theme.** Blue is the industry norm for "info", but it must be
  optically distinguishable from each theme's `accent` (also blue-ish) so an informational badge doesn't read as the
  brand affordance. 245 sits off every theme's accent hue: `default`'s accent is a low-chroma
  teal-leaning blue at ≈222 (info is bluer _and_ far more saturated); the Catppuccin accents are blue/indigo at
  ≈260–266 (info is a cooler sky/azure). One shared hue keeps `info` coherent across the theme matrix while reading
  unambiguously as blue.
- **`neutral` = hue 264 at near-zero chroma (0.002–0.012).** A genuinely achromatic gray — **below** each theme's
  surface-family chroma, so it reads as a semantic _status_ tone distinct in intent from the structural
  `surface`/`border` grays (which each carry that theme's subtle signature tint). At this chroma the hue is nearly
  irrelevant; 264 is a conventional neutral blue-gray anchor.

**The `neutral` naming collision, resolved.** Tailwind v4's built-in default palette defines
`--color-neutral-50` … `--color-neutral-950` (numeric suffixes). The host app's tone family uses **word** suffixes
(`--color-neutral-strong`, `--color-neutral-soft-text`, …) plus a bare `--color-neutral`. There is therefore **no
literal CSS custom-property collision** — `--color-neutral-soft` ≠ `--color-neutral-500` — so Tailwind's own
`bg-neutral-500` etc. keep working alongside `bg-neutral-strong` etc. Concretely:

- **No bare unsuffixed `--color-neutral` numeric _root_ exists.** The one bare token, `--color-neutral`,
  is a word alias to `--neutral-strong`; Tailwind does not define a bare `--color-neutral` (only the numbered steps),
  so nothing is shadowed.
- **`neutral` as a semantic _tone_ (word-suffixed) is a distinct concept from Tailwind's built-in gray _palette_
  (numeric-suffixed).** Both coexist safely.
- **Authors expressing the host app's semantic "neutral status" should reach for the tone family** (`bg-neutral-soft`,
  `text-neutral-soft-text`, `bg-neutral-strong`, …), _not_ the raw Tailwind numeric scale (`bg-neutral-500`). The
  numeric scale stays available but is not the on-taxonomy way to say "neutral status".

**Values (OKLCH).** `-strong` = `-soft-text` in the dark themes (a light chip color doubling as the solid fill,
exactly as `danger-*` does); `-contrast` is the light-on-strong (light themes) / dark-on-strong (dark themes)
foreground.

| Theme           | Tone      | contrast                  | soft                      | soft-border              | soft-text                 | strong                    | strong-hover              |
| --------------- | --------- | ------------------------- | ------------------------- | ------------------------ | ------------------------- | ------------------------- | ------------------------- |
| `default`       | `info`    | `oklch(0.985 0.005 245)`  | `oklch(0.945 0.026 245)`  | `oklch(0.885 0.045 245)` | `oklch(0.44 0.1 245)`     | `oklch(0.518 0.125 245)`  | `oklch(0.462 0.112 245)`  |
| `default`       | `neutral` | `oklch(0.985 0.002 264)`  | `oklch(0.945 0.004 264)`  | `oklch(0.88 0.006 264)`  | `oklch(0.4429 0.006 264)` | `oklch(0.4489 0.008 264)` | `oklch(0.399 0.008 264)`  |
| `latte`         | `info`    | `oklch(0.9578 0.006 245)` | `oklch(0.906 0.045 245)`  | `oklch(0.857 0.05 245)`  | `oklch(0.48 0.115 245)`   | `oklch(0.523 0.125 245)`  | `oklch(0.47 0.113 245)`   |
| `latte`         | `neutral` | `oklch(0.9578 0.004 264)` | `oklch(0.906 0.005 264)`  | `oklch(0.857 0.006 264)` | `oklch(0.47 0.008 264)`   | `oklch(0.47 0.01 264)`    | `oklch(0.42 0.01 264)`    |
| `frappe`        | `info`    | `oklch(0.3291 0.032 245)` | `oklch(0.353 0.068 245)`  | `oklch(0.4601 0.06 245)` | `oklch(0.742 0.1 245)`    | `oklch(0.742 0.1 245)`    | `oklch(0.702 0.11 245)`   |
| `frappe`        | `neutral` | `oklch(0.3291 0.006 264)` | `oklch(0.353 0.008 264)`  | `oklch(0.4601 0.01 264)` | `oklch(0.742 0.008 264)`  | `oklch(0.742 0.01 264)`   | `oklch(0.702 0.012 264)`  |
| `macchiato`     | `info`    | `oklch(0.2788 0.035 245)` | `oklch(0.3538 0.07 245)`  | `oklch(0.4259 0.06 245)` | `oklch(0.7497 0.1 245)`   | `oklch(0.7497 0.1 245)`   | `oklch(0.7233 0.11 245)`  |
| `macchiato`     | `neutral` | `oklch(0.2788 0.006 264)` | `oklch(0.3538 0.008 264)` | `oklch(0.4259 0.01 264)` | `oklch(0.7497 0.008 264)` | `oklch(0.7497 0.01 264)`  | `oklch(0.7233 0.012 264)` |
| `mocha`         | `info`    | `oklch(0.2429 0.03 245)`  | `oklch(0.324 0.07 245)`   | `oklch(0.4037 0.06 245)` | `oklch(0.7664 0.1 245)`   | `oklch(0.7664 0.1 245)`   | `oklch(0.7131 0.11 245)`  |
| `mocha`         | `neutral` | `oklch(0.2429 0.006 264)` | `oklch(0.324 0.008 264)`  | `oklch(0.4037 0.01 264)` | `oklch(0.7664 0.008 264)` | `oklch(0.7664 0.01 264)`  | `oklch(0.7131 0.012 264)` |
| `high-contrast` | `info`    | `oklch(0.99 0.002 264)`   | `oklch(0.955 0.022 245)`  | `oklch(0.72 0.055 245)`  | `oklch(0.26 0.07 245)`    | `oklch(0.4 0.08 245)`     | `oklch(0.34 0.075 245)`   |
| `high-contrast` | `neutral` | `oklch(0.99 0.002 264)`   | `oklch(0.955 0.003 264)`  | `oklch(0.72 0.005 264)`  | `oklch(0.26 0.004 264)`   | `oklch(0.4 0.006 264)`    | `oklch(0.34 0.005 264)`   |

`high-contrast` is a light theme on a widened lightness
ladder (step 11 text on steps 1/2 at ≥7:1, step 8 edges at ≥4.5:1). Its row reads the `index.css` aliases off
its ramp (`-soft` = step 3, `-soft-border` = 7, `-soft-text` = 11, `-strong` = 9, `-strong-hover` = 10);
`-contrast` is the near-white its `variables` declare.

**Contrast (WCAG AA, ≥4.5:1).** Computed as OKLCH → linear-sRGB → WCAG relative luminance (axe-core's
`color-contrast` model). Every `soft-text`-on-`soft` and `contrast`-on-`strong` pairing, all 6 themes in the
table:

| Theme           | Tone      | soft-text on soft | contrast on strong |
| --------------- | --------- | ----------------- | ------------------ |
| `default`       | `info`    | 6.58:1            | 5.28:1             |
| `default`       | `neutral` | 6.53:1            | 7.16:1             |
| `latte`         | `info`    | 4.93:1            | 4.77:1             |
| `latte`         | `neutral` | 5.16:1            | 6.04:1             |
| `frappe`        | `info`    | 4.90:1            | 5.39:1             |
| `frappe`        | `neutral` | 4.88:1            | 5.35:1             |
| `macchiato`     | `info`    | 5.02:1            | 6.62:1             |
| `macchiato`     | `neutral` | 5.00:1            | 6.58:1             |
| `mocha`         | `info`    | 5.98:1            | 7.83:1             |
| `mocha`         | `neutral` | 5.95:1            | 7.77:1             |
| `high-contrast` | `info`    | 13.59:1           | 8.89:1             |
| `high-contrast` | `neutral` | 13.63:1           | 8.95:1             |

**D4 conformance.** Both tones are named by **function, never verdict**: `info` is informational, `neutral` is the
absence of a verdict. Per design_system_authoring.md §6, **`neutral` is the host app's _preferred_ status tone**: the
product UI reaches for it (plus app-level `attention`/`change`) rather than grading a signal with `success`/
`destructive`.

## Enforcement policy (D3)

The policy is two-tier:

1. **Hard-ban raw palette-color utilities in changed files.** `bg-red-50`, `text-blue-600`, `border-green-500`, and
   any other literal Tailwind palette color are disallowed for files a change touches. Color must come through a
   semantic token utility (`bg-success-soft`, `text-destructive-soft-text`) or, transitionally, the arbitrary
   `bg-[color:var(--token)]` form. This keeps color themeable and on-taxonomy.
2. **Tailwind's default spacing/type utilities stay legal.** `p-2`, `gap-4`, `text-sm`, `font-medium` remain fine
   everywhere (they resolve through the host app's own `@theme` scale). No magic-number spacing/font-size may be
   introduced in touched files — reference the scale.

**The guard:** `pnpm run check:design-tokens`. It covers `packages/ui/src` and `packages/view/src`, the
published `@statebloom/ui` and `@statebloom/view` layer, which is held to the same standard as the app that
consumes it (no other package is in scope). The published layer is scanned whole on every run
(`node scripts/statebloom-guards/design-tokens.mjs`) and carries no grandfathered violation. Where a host
app's source is checked too, only its changed and untracked files are scanned. Its checks:

- **Palette color** — raw Tailwind palette-color utilities, per rule 1 above.
- **Class constants** — `BTN_*`/`CARD_*`/`BADGE_*` class constants (ad-hoc substitutes for the shared
  primitives). In a host app's changed files, a file that already carried one keeps it.
- **Inline `<svg>`** — inline `<svg>` markup, with the same allowance for a host app's files; icons come from the
  shared registry via `icon('Name', opts)`. Exempt by role: the
  registries themselves (the host app's `ui/icon.ts`, `packages/view/src/icon.ts`), the data-driven
  polyline primitive `packages/ui/src/sparkline.ts`, and `*.test.ts` files (a11y/render tests assert against
  rendered `<svg>` output).
- **z-index** — raw `z-*` / `z-[...]` utilities outside the six named layer tiers below.
- **Logical properties** — physical `ml-*`/`mr-*`/`pl-*`/`pr-*` utilities in the primitive layer
  (the host app's `ui` layer and `packages/ui/src`); use `ms-*`/`me-*`/`ps-*`/`pe-*`.
  `packages/view/src` is excluded: it is headless behaviour, not the styled primitive layer.

Every check matches against comment-blanked source (the comment/string-aware scanner in
`scripts/lib/blank-js-comments.mjs`, shared with `check-html-sinks.mjs`), so a comment that merely
_describes_ a banned pattern is not a violation. Every check has a negative control, a planted violation the
guard must fail on (`pnpm run test:guards`).

The guard does **not** flag an arbitrary `bg-[color:var(--…)]` where a bridged utility exists, and does not
enforce the `@layer` order.

## Verifying the bridge

```sh
# build the host app (its web bundle)
# then, in a file, use e.g. `class="bg-success-soft text-lg p-2 bg-destructive"` and rebuild —
# the utilities appear in dist/assets/index-*.css referencing the right custom properties.
```

## Layer (z-index) + elevation (shadow) scale

Static, non-per-theme axes — same reasoning as typography/spacing: stacking order and shadow depth don't vary by
theme, so both are declared once in the same `@theme` block in `index.css`, right after the leading tokens.

### Layer tiers (`--z-index-*` → `z-<name>`)

Six named tiers, ascending, with a single clear total order:

| Tier      | Value        | Role                                                                                        |
| --------- | ------------ | ------------------------------------------------------------------------------------------- |
| `base`    | `0`          | Default document flow / explicitly-backgrounded decoration with no stacking need of its own |
| `raised`  | `10`         | Small, **local** stacking above immediate sibling content only — never a page-level overlay |
| `sticky`  | `30`         | Content pinned in normal page flow via `position: sticky`                                   |
| `overlay` | `50`         | Page-level overlays: scrims, panels, dropdowns, floating toolbars/notices                   |
| `toast`   | `100`        | Transient notifications — must win over `overlay`                                           |
| `dev`     | `2147483000` | Devtools/debug-only overlays — far above every app tier so a debugging aid is never hidden  |

`base < raised < sticky < overlay < toast < dev`.

**Native `<dialog>` and the top layer.** `OverlayElement` (the owned modal primitive `TaskDetailPanelElement`,
`CommandPaletteElement`, etc. build on) calls `.showModal()`, which renders the dialog in the browser's **top
layer**, a distinct stacking structure defined by the HTML/CSS spec, entirely separate from the normal z-index
stacking context tree. A top-layer element always paints above every element in ordinary stacking contexts,
**regardless of z-index value**, and this cannot be overridden by giving something a bigger number. There is
therefore **no token for it**: assigning one would misrepresent it as another rung on this ladder, when
structurally it sits **above `dev` and everything else, unconditionally**. Treat the top layer as an implicit
tier above `dev` that CSS does not name.

### Elevation (shadow) tokens (`--shadow-*` → `shadow-<name>`)

Four tokens, named after the **same tiers** they conceptually pair with, and deliberately **not** `sm/md/lg/xl`,
which would silently override Tailwind's own built-in shadow scale (`shadow-sm`/`shadow-md`/`shadow-lg`) that
existing components use:

| Token              | Pairs with tier | Reasoning                                                              |
| ------------------ | --------------- | ---------------------------------------------------------------------- |
| `--shadow-raised`  | `raised`        | Subtle local lift — smallest step, close to Tailwind's own `shadow-sm` |
| `--shadow-sticky`  | `sticky`        | A whisper of separation below a pinned header                          |
| `--shadow-overlay` | `overlay`       | Clear depth for a page-level panel/dropdown/toolbar                    |
| `--shadow-toast`   | `toast`         | Deepest, most diffuse — a toast floats highest and most separated      |

`base` and `dev` intentionally have **no** shadow token: `base` content is flush with the page (Tailwind's own
`shadow-none` covers an explicit reset), and the dev inspector keeps its own bespoke `box-shadow` in
`dev/inspector.css`, a debug-only affordance that is not part of the shared design language.

**Adoption.** Existing `shadow-sm`/`shadow-md`/`shadow-lg` usages are Tailwind's own tokenized shadow scale, not
magic numbers, so they are not a rule violation; move a component to the tier-named token when it is next
touched, per design_system_authoring.md's "smallest API that works" philosophy. The shared primitives use the tier
tokens: **card** (`shadow-raised`), the **date-picker** popover and **combobox** listbox (`z-overlay` +
`shadow-overlay`), and the **toast** card (`z-toast` + `shadow-toast`). See "Dark-mode elevation policy:
border-led, not shadow-led" below for why each of them keeps its border.

### Dark-mode elevation policy: border-led, not shadow-led

The four `--shadow-*` tokens above are a **single literal value per tier**, not per-theme data: unlike the color
ramp tokens, they are declared once in `index.css`'s root `@theme` block and do not vary across the app's light,
dark, and Catppuccin themes. A `rgb(0 0 0 / X)` shadow has good contrast composited over a light canvas and very
little over an already near-black dark canvas, so the shadow all but disappears in dark themes.

What keeps an elevated surface legible in dark themes is a **border**, not the shadow. Each of the four shared
primitives that use a shadow tier pairs it with a real, always-on border in every theme:

- `card.ts`'s `cardBase` carries a bare `border` (tone-colored via `cardTones`, e.g. `border-border` for
  `neutral`).
- `date-picker.ts`'s `dialogBase` carries `border border-border`.
- `combobox.ts`'s `listboxBase` carries `border border-border`.
- `toaster-element.ts`'s toast card carries a bare `border` plus a tone-colored border from `TYPE_CLASS`
  (`border-destructive-soft-border` / `border-success-soft-border` / the neutral default).

In a dark theme, that border is what a user perceives as "this surface is separated from the canvas"; the shadow
adds a secondary depth cue that mostly reads in light themes. Any primitive that adopts one of the four
`shadow-<tier>` utilities should pair it with a real border for the same reason, rather than relying on the
shadow alone to read in dark themes.

**Why not a `gray-a`-based shadow instead?** The alpha ramp (`themes/alpha-ramps.ts`, `--gray-a1`..`--gray-a12` in
`index.css`) is alpha-based rather than a fixed literal, so a `gray-a` shadow would darken (and thus read) against
both a light and a dark canvas; `alpha-ramps.test.ts` verifies that compositing behavior. No shadow token consumes
it. Doing so would mean extending `ThemeDefinition`/each theme file's `rampVariables` with per-theme (or
per-appearance) shadow values. Border-led elevation needs no extra tokens or wiring; a `gray-a`-backed
`--shadow-*` remains an available option.

### Verifying the bridge

Same method as the color/typography bridge: build, reference a new utility in a throwaway file, rebuild, grep the
compiled CSS, then revert.

```sh
# build the host app (its web bundle)
# temporarily reference e.g. `class="z-overlay z-toast shadow-overlay shadow-toast"`, rebuild, then:
grep -o "\.z-overlay{[^}]*}\|\.shadow-toast{[^}]*}" dist/assets/index-*.css
# → .z-overlay{z-index:var(--z-index-overlay)}
# → .shadow-toast{--tw-shadow:...;box-shadow:...}
```

## Component gallery

Visual QA infrastructure: a standalone route for rendering isolated owned primitives outside the full app, plus a
Playwright suite that screenshots them across the theme matrix, axe-scans them, and checks overlay focus
containment + `prefers-reduced-motion`. This section is the "how do I add to it" reference.

### Vehicle (D9) — a second Vite HTML entry, not Storybook

The gallery is not Storybook: Storybook would need to replicate this repo's exact Vite + Tailwind v4 + token
pipeline, a drift risk the host project's dependency policy avoids. The gallery is a **second Vite multi-page
entry** inside the existing web app build:

- `gallery.html` in the host app — a static page, sibling of `index.html`. Loads the real `index.css` via its
  own `<link rel="stylesheet" href="/src/index.css">`, so tokens/Tailwind load byte-identical to the app (otherwise
  the screenshots would not reflect the app). See the build-output note below for why this is a `<link>` and not a
  JS import.
- `gallery/main.ts` in the host app — its bootstrap. Applies a theme and manually instantiates a small
  set of standalone owned elements into sectioned containers.
- The host app's `vite.config.ts` lists both entries in `build.rollupOptions.input` so `vite build` emits
  `gallery.html`'s bundle alongside the SPA's.

**Multi-page build output naming.** Two side effects of the `input: { gallery, index }` map are not obvious from
Vite's docs:

1. The object _key_ becomes the entry's chunk name. Renaming the app's entry key from `index` to, say, `main`
   renames its output from `dist/assets/index-*.js` to `dist/assets/main-*.js`. Keep it as `index` so
   `.size-limit.json`'s `dist/assets/index-*.js` glob keeps resolving.
2. Both entries reference the same real `index.css` (`gallery.html` loads it via its own
   `<link rel="stylesheet">` rather than a JS-side `import` in `gallery/main.ts`, so each entry's CSS build stays
   independent). Vite/Rollup **content-dedupes** the two into one physical asset, but the auto-generated name for
   that shared asset is borrowed from whatever unrelated chunk Rollup associates it with (e.g.
   `openOverlay-*.css`), which `.size-limit.json`'s `dist/assets/index-*.css` glob would not match.
   - **Do not** set `build.cssCodeSplit: false` to fix the name: it merges all CSS into one file, including
     `dev/inspector.css` (the dev-only debug overlay's stylesheet, lazy-loaded behind `import.meta.env.DEV` and
     never part of the production graph), which would ship `.sb-inspector` rules to every user.
   - **What the config does**: a targeted `build.rollupOptions.output.assetFileNames` function. It identifies the
     dev-inspector CSS asset by its `originalFileNames` (self-reports `src/dev/index.ts`) and leaves it
     untouched; every _other_ CSS asset (the shared `index.css` one) is pinned to `index-[hash].css`. This
     changes naming only, not chunking, so `dev/inspector.css` stays out of the production bundle
     (`grep -c sb-inspector dist/assets/index-*.css` → `0`).

**The gallery never calls `createApp()` and mounts zero `mount*` controllers.** Those need routing, the store,
and auth to boot. The gallery only renders elements that can construct and render standalone.

### Theme matrix (D10)

`gallery.html?theme=<id>` selects one of the six gallery themes (`default`, `latte`, `frappe`, `macchiato`,
`mocha`, `high-contrast`; D10's "catppuccin-mocha" is this registry's `mocha`), applied via the real `applyTheme()` (setting
`data-theme`, resolved by the linked `themes.css`) before the gallery mounts its entries.

The **composed-surfaces tier** (D10: `default` + `mocha` only) is scaffolded but empty: `gallery.html`'s
`composed-surfaces` section renders an explanatory empty state, and its theme-scoped screenshot test in
`gallery-visual.spec.ts` is wired to receive a composed surface when one exists.

### Determinism

`src/gallery/main.ts` sets `[data-e2e-mode='true']` on `<html>` unconditionally, the same mechanism
`index.css` uses to zero out animation/transition durations for the app's own E2E suite. The gallery route
has no live experience to preserve motion for, so this is always on, not env-gated.

### Testing (gallery-visual.spec.ts, gallery-a11y.spec.ts)

- **Visual regression** — `expect(locator).toHaveScreenshot()`, scoped to each primitive's own container (never
  full-page, for stability/speed). Baselines live under Playwright's default snapshot directory next to the spec
  file and are **committed** like any other test fixture (they are the reference images, not an ephemeral run
  artifact like `test-results/`/`playwright-report/`, which stay gitignored). Regenerate deliberately with
  `--update-snapshots` when a primitive intentionally changes.
- **Axe scanning** — `@axe-core/playwright`'s `AxeBuilder`, the same pattern `a11y.spec.ts` already uses,
  scoped per primitive via `.include(...)`. `analyze()`'s default rule set includes `color-contrast` — no extra
  wiring is needed for contrast rules.
- **Overlay focus containment** — Tab repeatedly and assert `document.activeElement` never leaves the dialog; this
  exercises the native `<dialog>` `showModal()` focus trap.
- **`prefers-reduced-motion`** — `gallery.html` carries one small, explicitly labeled test fixture (not a
  primitive) whose CSS is gated the correct way (`@media (prefers-reduced-motion: no-preference)`), and the spec
  drives it with `page.emulateMedia({ reducedMotion })`. That exercises the mechanism end-to-end, so an animated
  primitive can be tested the same way.

### Gate placement (D11) — split: measurement is automatic, screenshots are on-demand

The gallery suite runs in **two modes off one config** (`playwright.ui-check.config.ts`), selected by the
`UI_CHECK_CONFORMANCE_ONLY` environment variable:

- **Conformance mode** (`UI_CHECK_CONFORMANCE_ONLY=1`) runs every `gallery-*.spec.ts` **except**
  `gallery-visual.spec.ts`. It runs automatically before a push.
- **Full mode** runs every `gallery-*.spec.ts`, screenshots included. It runs on demand.

**Why the measurement half runs automatically.** CSS-cascade and rendered-layout failures (a relocated toast
stack, a permanently visible skip link, a `whitespace-nowrap` label forcing horizontal scroll at a 320px viewport)
pass every unit test, because **jsdom has no layout engine**. Only a real browser sees this class of defect, and
on-demand tooling only sees it when someone happens to run it. The conformance specs need only the SPA's own Vite
dev server against `gallery.html`: no Docker, no database, no application server, no auth.

**Why `gallery-visual.spec.ts` stays out.** Platform, not runtime. Every baseline in
`gallery-visual.spec.ts-snapshots/` carries the `-chromium-darwin` suffix, and Playwright resolves
baselines per platform. On a Linux runner it would look for `-chromium-linux` files that do not exist and either
fail wholesale or generate fresh baselines and pass vacuously. It cannot be a meaningful portable check without a
second, separately maintained baseline set, so it must not be added to any Linux CI job.

**No curated file list.** `testMatch` is a glob-shaped `RegExp` in _both_ modes, so a new
`gallery-<something>.spec.ts` joins both modes automatically; there is no name array to forget to
update. The single exclusion is anchored to the exact filename `gallery-visual.spec.ts`, so a
`gallery-visual-tokens.spec.ts` would still run in conformance mode rather than be dropped.

**Diagnosing a red baseline — drift vs. regression, not reflexive `--update-snapshots`.** A failing
`toHaveScreenshot` here means "the primitive renders differently than the committed reference," not
"the reference is wrong." Before regenerating anything:

1. Pull the actual/expected/diff PNGs for the failing entry from `test-results/` (`Read` renders them
   directly) and name the visual delta in words. **If there is no diff PNG at all, stop and read the
   failure text instead** — Playwright cannot diff two images of different sizes, so a bounding-box
   size change emits only `expected`/`actual` and no red overlay. That silence is itself the
   diagnosis (see "size mismatch," below), not a broken run.
2. **Test the shift hypothesis before attributing anything**: compare `expected[y]` against
   `actual[y ± 1]`. A one-row clip-rectangle rounding flip is the most common cause of a red
   gallery baseline, and it produces a _large_ differing-pixel count from a render that did not
   change at all, so a big number is not evidence against it. Try **both** directions, comparing
   only the overlapping rows; if either yields zero differing pixels, the render is byte-identical,
   steps 3–6 have nothing to find, and you go straight to the safety check in "a third category,"
   below. This test is cheap and runs first because it can end the investigation early.
3. Find when the baseline was last regenerated: `git log --oneline -- gallery-visual.spec.ts-snapshots/<name>-chromium-darwin.png`.
4. Find candidate causes: `git log <that-commit>..HEAD -- <the primitive's source file(s)>`, plus the
   corresponding `gallery/main.ts` and `gallery.html` entries in the host app (config or markup
   changes there can move pixels just as much as the component's own source).
5. Read each candidate commit's diff and confirm — don't assume — that it explains the _specific_
   delta observed. A commit merely "touching" the file is not evidence; the diff has to visibly
   produce that pixel change.
6. If nothing in the primitive's own source explains the delta, suspect a **cross-component CSS
   leak** before concluding "probably fine": a global selector scoped by bare ARIA role or attribute
   (e.g. an `index.css` rule like `[role='grid'] [role='columnheader']` written for one component)
   can silently style any other component that shares the same role, with no import or reference
   between them to grep for. A virtual-list header rule, for example, also matches the date-picker's
   calendar grid, which legitimately uses `role="grid"` per the WAI-ARIA APG pattern. That is a real
   regression, not drift: fix it at the CSS selector, never re-baseline it.
7. Only regenerate the baselines confirmed as intended changes, scoped to exactly those entries
   (`--update-snapshots -g "<entry names>"`) — never a blanket re-run of the whole suite, which would
   silently swallow an unrelated regression surfacing in the same pass.

   Scoping mechanics, because the obvious command over-selects: `-g` matches the **full** test title
   across **every** spec the config picks up, and `gallery-a11y`/`gallery-usability` carry tests with
   the _same_ titles as the visual ones. Pass `gallery-visual.spec.ts` as a positional file
   filter, anchor each alternative with `$`, and confirm the selection with `--list` (it must print
   the exact count you diagnosed) **before** passing `--update-snapshots`.

If a component's styling changed in several unrelated commits between baseline regenerations, no
single-run diff will separate them cleanly; expect step 5 to take real time for anything beyond a
one-commit gap.

**Working on a tree whose baselines are already red — sequence the commits, don't weaken the
gate.** The `gallery-visual-drift` check requires any change to a watched file
(`packages/ui/tokens.css`, `packages/ui/tokens.json`, the host app's `index.css`) to carry a
companion baseline touch, and both of its documented remedies assume the suite is green: regenerating
would sweep the unrelated reds into your diff, and an exceptions-ledger row demands a full
regeneration that produces zero changes, which an already-red tree cannot produce. Do not bypass the
hook or loosen the gate; land the work in **two commits, in this order**:

1. **Regenerate the unrelated reds on their own**, touching nothing else, with the ±1 diagnosis for
   each recorded in the commit message. This commit changes only files under
   `gallery-visual.spec.ts-snapshots/`, so it is reviewable as exactly what it is, and
   `git status` afterwards must show the entry count you diagnosed and nothing more.
2. **Then make the real change.** Its baseline touch is now the only one in the diff, the gate reads
   it correctly, and a reviewer can see which pixels your change moved.

The gate is deliberately coarse (see its own header); the ordering is what makes it read correctly.

**A third category: a red baseline with no regression behind it.** This category has **two
mechanisms**: 1px clip-rectangle rounding (the dominant one) and local Chromium/Playwright
rendering-version drift. They are documented together because they share a disposition (diagnose,
confirm nothing shipped moved, re-baseline) and because they **co-occur in the same entry**.

**A commit touching a file is not evidence it moved a pixel.** Before blaming a token/CSS commit,
diff only the declarations that matter (e.g. the `--token: oklch(...)` lines of
`packages/ui/tokens.css`). A commit that adds a header comment or reorders prose changes no value.

**Rendering-version drift (anti-aliasing).** Diff `expected.png` against `actual.png` channel by
channel (`PIL`/`Pillow` or equivalent), not by eye at thumbnail scale. The signature is: every flat,
solid-fill interior pixel byte-identical, and every differing pixel on an anti-aliased edge (a
rounded corner, a border, or a text glyph). A rounded `progress` bar can look as if the whole track
changed color while only its top/bottom edge rows differ. A genuine CSS/token regression instead
moves the color, position, or size of the UI chrome and shows up across a whole shape, not just its
edges.

**Clip-rectangle rounding.** Every gallery entry sits at a **fractional `y`** on a very tall page at
DPR 1. Playwright rounds the element clip to integer device rows, so a small cumulative fractional
layout change **anywhere upstream on the page** flips that rounding. The clip then either starts one
row earlier or later (an exact translation of otherwise identical content) or spans one extra row (a
size change). Nothing about the primitive itself has to change, and the entry that _caused_ the
fractional shift is generally not the entry that goes red.

The rounding flips either way depending on the fractional part, so the shift test must try **both**
`±1`. The whole test, for equal-sized images (crop to the overlap, compare, try both directions):

```python
from PIL import Image, ImageChops

expected, actual = Image.open("expected.png"), Image.open("actual.png")
w, h = expected.size
for d in (1, -1):  # both directions: the rounding flips either way
    lo, hi = max(0, -d), min(h, h - d)
    diff = ImageChops.difference(
        expected.crop((0, lo, w, hi)), actual.crop((0, lo + d, w, hi + d))
    )
    print(d, sum(1 for px in diff.getdata() if any(px)))
```

**Why this misleads if you do not test for it.** A uniform 1px translation leaves flat interiors
byte-identical _exactly as AA drift does_, so the flat-interior check returns a clean result for
both and does not discriminate between them. And because clip rounding produces a **large**
diff-pixel count from a **byte-identical** render, a reader who only knows about AA drift sees
thousands of differing pixels, concludes "far too big to be AA drift," and suspects a regression in a
render that did not move at all.

**The safety check that makes a translation re-baselineable.** A shift is only benign if nothing
entered or left the frame: the row _gained_ and the row _lost_ must both be page background, with no
UI content clipped off and none revealed. Check those two rows explicitly before regenerating; a
shift that drops or reveals a row of actual chrome is a clipping bug, not drift.

- **Test the row for uniformity, not for a hardcoded background color.** Each theme has its own page
  background (the Catppuccin themes are dark), so a check written against one light value flags clean
  dark-theme entries. Allow ±1 per channel: edge rows can differ by exactly 1 LSB.
- **Content that overflows the element's box is exempt, if the overflow is by design.** The `slider`
  thumb is centred on the rail and hangs outside the container (`gallery-visual.spec.ts`'s density
  block documents this overhang). Playwright clips to the bounding box, which never included the whole
  thumb, and which single row of the overhang the clip catches is decided by the same rounding. That
  is drift. The rule the check enforces is "no chrome that belongs inside the box left it", so before
  calling a non-background edge row a clipping bug, confirm its pixels are not overflow from an
  absolutely positioned or negatively offset child.

**A size mismatch is a distinct failure mode, and it is immune to `maxDiffPixelRatio`.** When the
clip spans one extra row, the two images differ in height. Playwright's `comparators.js` returns an
error on `pixelsMismatchError || sizesMismatchError`, so a size change fails **unconditionally**:
`playwright.ui-check.config.ts`'s `toHaveScreenshot: { maxDiffPixelRatio: 0.02 }` does not apply to
it, and no tolerance would. Playwright also cannot render a diff image for mismatched sizes, so step
1's "pull the diff PNG and name the delta in words" yields _nothing_. The missing diff PNG is the
tell.

**A size mismatch settles nothing by itself — measure the element, not the PNG.** Two images of
different size tell you the ±1 shift test cannot run, and nothing more; they are evidence neither of
drift nor of regression. **Decide a size mismatch on the element's own _fractional_ height, not on
the PNG's integer height.** Playwright's clip is `enclosingIntRect` —
`ceil(y + h - 1e-3) - floor(y + 1e-3)`, `playwright-core/lib/server/helper.js` — so for a
**fractional** `h`, moving `y` alone changes the row span with nothing about the element changing.
Measure `getBoundingClientRect()` live:

- **`h` unchanged, `y` moved** → clip re-rounding. Drift; re-baseline once the gained/lost-row safety
  check below passes.
- **`h` changed** → a real geometry change. Name the commit or fix the CSS; never re-baseline it.

**Compact-density entries are the ones that change size.** `--spacing: 0.2rem` (0.8 × 0.25rem) gives
compact entries fractional heights, while comfortable entries measure whole pixels, so a comfortable
entry can only _translate_ and only a compact one can change size. The usual cause is markup added
**upstream on the page** that touches no primitive at all. To confirm, remove the suspected upstream
entries from the live DOM and check that the committed baseline heights return exactly. When many
baselines go red at once, sort the failures by their `gallery.html` line number before opening a
single PNG: a clean boundary (everything below one line fails, everything above passes) is the
signature of an upstream insertion; a scatter is not.

**AA drift co-occurs with a shift — de-shift first, then classify the residual.** An entry can be a
1px translation _plus_ genuine glyph anti-aliasing. After subtracting the translation, the residual
has the AA signature described above: differences confined to text columns and edges, zero in flat
interiors.

**How to tell a regression from this whole category, in order:**

1. Check whether the token/CSS commit actually changed values: `git diff <before>..<after> --
   <file>`, isolated to the specific declarations (not "the file has commits since the baseline" —
   that's necessary but not sufficient). A commit that only reformats or reorders is not a candidate
   cause, no matter how recent.
2. **De-shift before you classify anything.** Run the `±1` test from step 2 of the triage list above
   and subtract any whole-image translation first, and treat a size mismatch as its own answer.
   Flat-interior equality **does not discriminate** between a translation and AA drift — both leave
   interiors byte-identical — so running step 3 against a comparison that still contains a shift
   yields a confident wrong answer.
3. If a real value change exists, inspect the (de-shifted) diff at the pixel level, not just by eye
   at thumbnail scale: sample flat interior pixels of the affected shape/text block and compare RGB
   values directly. Identical interior pixels with differences confined to edges/glyphs point to
   rendering drift; differing interior pixels point to a genuine regression.
4. Neither mechanism is fixed by editing source — there is no token or CSS change that makes a
   different Chromium build anti-alias identically to an older one, and none that un-rounds a
   fractional clip rectangle. The correct response is to regenerate the affected baselines (after
   confirming via steps 1–3 that nothing shipped actually moved, and via the gained/lost-row check
   that nothing was clipped), not to hunt for a CSS cause that isn't there.

**Proving the absence of a hidden regression across the whole suite.** Per-entry triage scales
badly past a handful of failures, and it says nothing about the entries that _passed_: a genuine
regression sitting just under the tolerance is invisible to it. Score every baseline instead:
compare all of them at zero tolerance, then divide each entry's differing-pixel count by its own
`0.02 × w × h` budget. A continuum of ratios straddling 1.0 with no gap at the boundary is the
signature of one uniform drift population being cut by a tolerance; a localised regression instead
shows a cluster of large ratios separated by a clear gap from everything else. Run this before
re-baselining in bulk: it is the cheapest available evidence that a bulk regeneration is not
swallowing something.

This category has no code fix and cannot be prevented by review: a `^`-range `@playwright/test`
dependency (or a locally cached Chromium/headless-shell binary changing under an unrelated
`pnpm install`/`playwright install`) can invalidate every baseline with no application code
touched. The `gallery-visual-drift` check targets the other failure mode: a token/shared-CSS
value change landing with no companion baseline update in the same diff, which does have an
in-commit fix. It does not detect either mechanism in this category; clip rounding in particular has
no watched file to key off, since the fractional shift originates elsewhere on the page. Only the
full screenshot run plus this diagnostic can.

**A watched file can change with a _proven_ zero pixel impact**: a full update of the rendered baselines
(`--update-snapshots=all`) regenerates every baseline byte-identical, so there is no companion touch
to commit (for example, moving a rule from `[data-checked]`/`[data-state]` selectors to `:state()`
changes the DOM channel a rule matches on, not the rendered
result). `scripts/gallery-visual-drift-exceptions.tsv` records exactly that case: a row pairs the
watched file's path with a SHA-256 of the exact content proven zero-impact, so the gate accepts it
in place of a baseline touch. The row is self-scoping — it matches only that exact content, so any
later, unverified edit to the same file stops matching automatically and must earn its own
companion touch (or its own new row) like any other change; see the ledger's own header for the
earn-a-row procedure. This is narrower than it sounds: it does not exempt a _file_ from the gate,
only one specific, already-verified version of it.

The same suite also runs `gallery-usability.spec.ts`, which turns objective rendered criteria
into measurements: page-level reflow at narrow/short viewports, long/localized-content clipping,
24px pointer targets, visible keyboard focus, forced-colors state/focus, and rendered ARIA state.
Actual screen-reader speech quality, physical-device keyboard/autofill behavior, and subjective copy
clarity remain manual checks; they are not approximated by brittle browser assertions.

### Adding a new primitive to the gallery

1. Add a section to the host app (`<section data-gallery-section="...">` with a
   `data-gallery-entry="..."` container).
2. In the host app's `gallery/main.ts`, import the element (a real side-effect import if it
   self-registers via `customElements.define`, per the element-registration-safety convention) and mount it into
   the new container — no store/auth/routing dependency allowed; if a primitive needs one, it belongs in the SPA,
   not the gallery.
3. Add its screenshot test(s) to `gallery-visual.spec.ts` (loop over `PRIMITIVE_THEMES` for the 5-theme
   matrix, or `COMPOSED_SURFACE_THEMES` if it is a composed surface) and its axe scan to
   `gallery-a11y.spec.ts`, scoped to the new container via `.include(...)`.
4. Run `ui-check` locally; on first run it creates new baseline screenshots — review them, then commit.

If the bundled Playwright browser is unavailable, set
`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to a compatible local Chromium executable before running the
same gate. `PLAYWRIGHT_UI_CHECK_PORT` selects an alternate isolated gallery port when 5199 is
already occupied.

## Forced-colors policy

StateBloom is authored for `forced-colors: active` (Windows High Contrast and equivalents), not only tested for
it: each covered component carries an explicit forced-colors rule, and
`gallery-usability.spec.ts`'s "forced-colors mode preserves focus and state without color alone" test checks the
result. This section is the policy; the implementation lives at the call sites cited below, not in one central
file (see "Where the rules live," below).

### What forced-colors actually does

`forced-colors: active` replaces the author's palette wholesale, not selectively: `background-
color`, `color`, non-`SystemColor` `border-color`, and `box-shadow` all resolve to a small, fixed
system palette, regardless of the app's own `--*` theme tokens. Every ADR-0008 `data-*` state that
is styled as a pure background/border color swap — `data-selected`, `data-invalid`, `data-disabled`,
`data-dragging`, and every tone's `-soft`/`-soft-border`/`-soft-text` triplet — collapses to
indistinguishable system colors unless it also carries a channel the UA does not override.

### The channels that survive (the policy)

| Channel                                                                | Survives because                                                                                                                                                                                                                    | Used for                                                                                     |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `outline-style` + an explicit `SystemColor` keyword on `outline-color` | `outline` is a distinct CSS property from `box-shadow` (which forced-colors suppresses to `none`), and an author-specified `SystemColor` value (`Highlight`, `GrayText`, …) is a REQUEST for a system color, not an override target | Selection (`data-selected`), roving cursor, drag (`data-dragging`), focus (see below)        |
| `border-style` (`solid`/`dashed`/`dotted`/`double`)                    | Not color-adjusted                                                                                                                                                                                                                  | Validity (`data-invalid`), tone distinction (badge/card/toast)                               |
| `text-decoration-line`                                                 | Not color-adjusted                                                                                                                                                                                                                  | Selection reinforcement, tone distinction                                                    |
| `font-weight`                                                          | Not color-adjusted                                                                                                                                                                                                                  | Severity reinforcement (destructive tone)                                                    |
| `color: GrayText` (explicit)                                           | `GrayText` is the canonical forced-colors disabled `SystemColor` keyword                                                                                                                                                            | Disabled state that a themed text color alone would otherwise carry (e.g. `text-text-muted`) |

`SystemColor` keywords (CSS Color 4 §8.1) are the _one_ class of color value forced-colors leaves
alone: `Highlight`/`HighlightText` (the OS's "this is active/selected" pair — this policy's default
for "an interactive state is happening now"), `GrayText` (disabled), `Canvas`/`CanvasText`
(background/foreground defaults), `ButtonText`, `LinkText`, `Mark`.

**Not used as evidence:** `background-color`, `color` in general (only the explicit-
`GrayText` case above), and `box-shadow` (Tailwind's `ring-*` utilities). These are exactly the
properties forced-colors overrides, so a rule or a test asserting on them is a false-positive trap.

### Focus indicators (AC4) — system-color-aware, not a theme token alone

Most focus styling in this codebase is `focus-visible:ring-2 focus-visible:ring-focus-ring`
(Tailwind's `ring-*`, a `box-shadow`), exactly the property forced-colors suppresses, so those rings
vanish under forced-colors rather than degrading to a system color. Every focusable control in
`@statebloom/ui` and `@statebloom/view` therefore pairs its ring with `focus:outline-hidden` or
`focus-visible:outline-hidden`, never `outline-none`. Tailwind v4's `outline-hidden` sets
`outline-style: none` in normal rendering and, inside `@media (forced-colors: active)`,
`outline: 2px solid transparent; outline-offset: 2px`. Forced colors repaint that transparent
outline in a system color, so the focused control keeps a visible outline with no stylesheet from
the host app. `outline-none` sets `outline-style: none` in forced colors too, which leaves a
ring-only control with no focus indicator at all.

`pnpm check:gallery` checks this in Chromium with forced colors emulated: it presses Tab through
the gallery page and through every overlay a `data-gallery-open` trigger opens, and fails on any
focused control whose computed `outline-style` is `none` or whose `outline-width` is 0.

### Where the rules live (and why)

StateBloom has two component shapes, and each carries its forced-colors rules differently:

- **`@statebloom/ui` primitives that bake in their own default look** (`input.ts`, `slider.ts`,
  `date-picker.ts`, `badge.ts`, `card.ts`, `errorState.ts`, and `@statebloom/view`'s
  `toaster-element.ts`) carry their `forced-colors:` Tailwind classes **inline, in the same class
  string as the state they extend** — co-located with the normal-mode styling, and shipped in the
  package's own `dist/*.js` output. An external adopter who doesn't use the host app's `index.css` therefore
  still gets forced-colors support, the focus outline included (`outline-hidden`, above): it travels
  with the component, not with this app's stylesheet.
  (`badge.ts`/`card.ts` share one small map, `packages/ui/src/tone-forced-colors.ts`, since they key off
  the same 5-value `tone` union. The same map also carries the identical cues under Tailwind's built-in
  `print:` variant, written as full literal classes so Tailwind's scanner emits them; no
  `print-color-adjust`, no custom variant.)
- **Headless primitives that ship zero CSS by design** (virtual-list's `data-selected`/`data-cursor`
  rows, and the compound controls `radio-group.ts`/`toggle-group.ts`/`accordion.ts`, which have no
  baked class strings at all) get their forced-colors rules where their normal-mode reference styling
  lives: `index.css`'s `@media (forced-colors: active)` block for virtual-list (alongside that file's
  `[role='row'][data-selected]` rule, the reference styled layer for a headless primitive, not the only
  correct answer), and `gallery.html`'s `data-[disabled]`/`data-[checked]`/`data-[state=on]` classes
  for the compound controls (where their disabled-text treatment lives). A standalone adopter of the
  bare headless primitive writes the equivalent rule against their own tokens, as they do for the
  normal look.
- **Tabs is a hybrid**: `tabs.ts` itself bakes in no default class at all
  (`TabsConfiguration.tabClass` is fully consumer-supplied), so its forced-colors treatment lives at
  its two call sites, the host app's gallery `mountTabs`/
  `mountTabsOrientation` — the reference demo, not the package.

### `forced-color-adjust` (AC5) — used nowhere, on purpose

`forced-color-adjust: none` opts an element out of the user's chosen palette. That is occasionally correct
(e.g. a color swatch whose entire purpose is the color) and almost always wrong. None of the covered components
has a case where the author's color is the subject matter rather than decoration, so **there is no use site**:
every rule adds a non-color channel instead of opting out of forced-colors. A change that reaches for
`forced-color-adjust` needs its own inline comment justifying the specific exception.

### What's covered, and what isn't

Covered (policy + implementation + a unit or e2e assertion, per component): tabs (selected,
disabled), input (invalid), virtual-list rows (selected, cursor), date-picker (selected day,
invalid trigger), slider (dragging), the compound controls radio-group/toggle-group/accordion
(disabled, and radio-group/toggle-group's checked/pressed equivalent of "selected"), and the
status surfaces: badge, card (both via the shared tone table), error-state (both variants), and
toast (error/success). `gallery-usability.spec.ts`'s "forced-colors mode preserves focus and state
without color alone" test sweeps all of the above, comparing each state element's non-color-adjusted
channels against a non-state sibling (or, for the slider's transient drag state, against its own
pre-drag snapshot) and naming the failing component+state in the assertion message.

Not covered: accordion's own open/closed `data-state`, and any component not listed above.
