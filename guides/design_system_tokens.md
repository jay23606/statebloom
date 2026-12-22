# Design System — Token Implementation Record

> **Intent:** [`design_system_authoring.md`](./design_system_authoring.md) — read it first for the naming
> spine (§1) and CSS substrate (§2). This document is the concrete record: real token names, real values,
> real file locations.

Where the authoring guide describes the `@theme` bridge and the OKLCH palette, this document lists the exact
tokens, the files they live in, and their values.

**Scope.** This record covers the tokens `@statebloom/ui` ships (`packages/ui/tokens.json` and the
`tokens.css` generated from it) and, in sections marked "Originating application only" or
"Contributors only", the token system of the application the package was extracted from and the way this
repository checks its own tokens. The marked sections name files that are not in this repository. The
public Tokens page on the docs site is this file without them.

## Where tokens live

`@statebloom/ui` ships one source of tokens, `packages/ui/tokens.json`, and one generated stylesheet,
`packages/ui/tokens.css`. The package's own theme is described below. The two homes the originating
application used, which is where the package's naming came from, are described in a marked subsection.

<!-- site:omit -->

### The originating application's two homes (by whether they vary per theme)

> **Originating application only.** This section describes the application `@statebloom/ui` was
> extracted from. The files and mechanisms it names are not in this repository, and `@statebloom/ui`
> ships none of them. The public Tokens page leaves it out.

| Kind                     | Varies per theme? | Home                                            | Applied by                                                                                                                                             |
| ------------------------ | ----------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Color + radius**       | Yes               | the host app's `themes/*.ts` (`ThemeVariables`) | Generated into `themes/themes.css` (`scripts/gen-theme-css.ts`) as `:root[data-theme='<id>']` rules; `applyTheme()` only sets `data-theme` on `<html>` |
| **Typography + spacing** | No                | `@theme` block in the host app's `index.css`    | Declared once, statically; Tailwind emits them into its `theme` cascade layer                                                                          |

**Why two homes.** Color tokens vary per theme and are switched at runtime (a generated `themes.css` keyed on
`<html data-theme>`), which is structurally unlike Tailwind v4's static `@theme`. Typography and spacing do
**not** vary per theme; routing them through the per-theme swap would force every theme object to carry
identical values, invite accidental per-theme forks, and add redundant per-theme declarations. So static tokens
are declared **once** in `@theme`, and only theme-varying tokens live in `ThemeVariables`.
<!-- /site:omit -->

### The packaged theme (`@statebloom/ui`)

`@statebloom/ui` ships a minimal starting-point theme for standalone adopters. Its ownership shape is
worth knowing before you edit it:

| File                      | Role                                                                                                                                                 |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/ui/tokens.json` | **Hand-edited source.** A [DTCG 2025.10](https://www.designtokens.org/TR/2025.10/format/) artifact: tool-neutral, portable, exported in the tarball. |
| `packages/ui/tokens.css`  | **Generated** from `tokens.json` by `scripts/gen-ui-tokens.mjs`. Exported. `node scripts/check-statebloom-generated.mjs` fails when it is stale.     |

A token change edits `tokens.json` and then runs `node scripts/gen-ui-tokens.mjs`. The naming and
emission rules below are what that script does.

**Naming.** A token's CSS name is its path segments joined by `-`: `accent.soft-border` →
`--accent-soft-border`. Two documented modifiers, both recorded as `$extensions` in the artifact: a
group with `prefix: false` contributes no segment (used by `structural`, whose members are
`--app-bg`, `--surface`, … with no shared prefix), and a token named `DEFAULT` elides its own
segment (`destructive.DEFAULT` → `--color-destructive`). Two tokens that would get the same name
fail the generator.

**Emission.** `tokens.css` has these blocks: the light block (every token with `rootVar !== false`
and no `theme: true`, as a fully resolved literal, except `--focus-ring`, see below); the dark,
high-contrast and dark-high-contrast colour values, each pinned by `data-theme` and again inside its
`prefers-*` media query, written in that order so that dark plus `prefers-contrast: more` picks
dark-high-contrast; `@theme inline` (colours with
`bridge !== false`); a plain `@theme` (groups with `theme: true`: type, motion, container
breakpoints, shadows and layer tiers, theme-independent literals, so not routed through a runtime
swap); and `@media print`, which re-declares the light colours.

**Geometry tokens on `:root`.** `--focus-ring-width` (2px) and `--icon-stroke` (2) are `:root`
custom properties, so a runtime override moves every focus ring and icon. The bridge gives them
Tailwind keys: `--ring-width-focus` and `--outline-width-focus` (`ring-focus`, `outline-focus`) and
`--stroke-width-icon` (`stroke-icon`). The guard fails a numeric ring or outline width under a focus
variant (`focus-visible:ring-2`). The container breakpoints `--container-sb-sm/md/lg` (26, 40 and
48rem; `@sb-sm:` and so on) cannot be custom properties, as container queries do not read them, so
they are `@theme` literals.

**Aliases on `:root` are literals, except one.** An alias with a `:root` custom property of its own
is written as a copy of its target's value, so overriding the target does not move it. The
exception carries `follow: true`: `--focus-ring` is
`--focus-ring: var(--accent-strong)` in every theme block, because a brand that re-points the
accent wants the ring re-pointed with it, and a ring left on the shipped accent beside brand-coloured
buttons and checkboxes reads as a different control. The ring stays legible because the accent's
`-strong` fill already has to reach 3:1 against the surfaces (it is the primary button's boundary);
the second generated table below checks the ring against `app-bg`, `surface` and `surface-muted` in
every theme, and `packages/ui/tokens.test.ts` fails under 3:1. The bridge is a different case:
`--color-destructive: var(--danger-strong)` points at `--danger-strong` because `destructive` is
`rootVar: false` and has no custom property of its own.

**Brand accent: which tokens per mode.** A brand re-points the six `--accent-*` properties
(`-soft`, `-soft-border`, `-soft-text`, `-strong`, `-strong-hover`, `-contrast`) once per mode, in
the selectors `tokens.css` uses, and leaves `--focus-ring` alone (it follows `--accent-strong`):

| Mode                 | Pinned selector                             | OS selector (on `:root:not([data-theme]), [data-theme='system']`)  |
| -------------------- | ------------------------------------------- | ------------------------------------------------------------------ |
| `light`              | `:where(:root, [data-theme='light'], …)`    | none (the light block is the default)                              |
| `dark`               | `:where([data-theme='dark'])`               | `@media (prefers-color-scheme: dark)`                              |
| `high-contrast`      | `:where([data-theme='high-contrast'])`      | `@media (prefers-contrast: more)`                                  |
| `dark-high-contrast` | `:where([data-theme='dark-high-contrast'])` | `@media (prefers-color-scheme: dark) and (prefers-contrast: more)` |

Keep each mode's shipped lightness and change hue and chroma, then check the brand values against
the pairs in the tables below. `packages/ui/README.md` § "A brand accent" has a complete stylesheet
with values that pass in all four modes.

**The dark lightness ladder.** In the package's `dark` theme every tone family (`accent`, `success`,
`warning`, `danger`, `info`, `neutral`) sits on one OKLCH lightness ladder: `-soft` 0.254 (a tint
just above `surface`), `-soft-border` 0.413, `-soft-text` 0.771, a light `-strong` fill (0.68 to
0.78), `-strong-hover` 0.05 lighter than `-strong`, and a dark `-contrast` for text on the fill. Only
hue and chroma differ between tones. `neutral` uses chroma 0.004 to 0.01 at hue 264 and `info` uses
hue 245, as in the light and high-contrast themes; `accent` uses the light theme's teal, hue 222.
The surfaces, borders and text are a grey-blue at hue 250 with chroma 0.018 or less, and the
Catppuccin flavors share none of these values. The `dark-high-contrast` theme uses a wider
ladder on near-black surfaces (`app-bg` 0.19, `surface` 0.16, `surface-muted` 0.13): `-soft` 0.25,
`-soft-border` 0.62, `-soft-text` 0.93, `-strong` 0.87, `-strong-hover` 0.92 and `-contrast` 0.15,
with each chroma capped to stay inside sRGB, and borders at 0.6, 0.7 and 0.78. Its text pairs
measure 12:1 or more. `packages/ui/tokens.test.ts` fails when a tone's `-soft` fill stops being a
tint of `surface` (above 1.5:1 against it) or its `-strong` fill drops below 3:1 against `surface`,
in any of the four themes.

**Contrast of the pairs `button()` and `badge()` use.** WCAG 2 contrast ratios, computed from
`tokens.json` (OKLCH to linear sRGB to relative luminance, the model axe-core's `color-contrast`
uses) and written here by `scripts/gen-ui-tokens.mjs`, so the table changes with the values. Text
needs 4.5:1. The primary fill against `surface` is the button's own boundary, which needs 3:1
(SC 1.4.11). `destructive` reads the `danger-*` family. A primary button is `-contrast` text on
`-strong`, hovered on `-strong-hover`; a badge and a subtle button are `-soft-text` on `-soft`; an
outline or ghost button is `-soft-text` on `surface`, except `neutral`, which uses `app-fg`.

<!-- generated:ui-token-contrast -->

| Theme                | Tone          | Primary button text | Primary button text, hovered | Primary button fill on `surface` | Badge and subtle button text | Outline and ghost button text on `surface` |
| -------------------- | ------------- | ------------------- | ---------------------------- | -------------------------------- | ---------------------------- | ------------------------------------------ |
| `light`              | `neutral`     | 7.16:1              | 8.86:1                       | 7.48:1                           | 6.53:1                       | 17.78:1                                    |
| `light`              | `info`        | 5.28:1              | 6.72:1                       | 5.51:1                           | 6.58:1                       | 7.71:1                                     |
| `light`              | `success`     | 5.03:1              | 5.47:1                       | 5.03:1                           | 6.54:1                       | 7.61:1                                     |
| `light`              | `warning`     | 5.77:1              | 4.82:1                       | 3.27:1                           | 6.41:1                       | 7.31:1                                     |
| `light`              | `destructive` | 6.14:1              | 8.33:1                       | 6.58:1                           | 7.21:1                       | 8.28:1                                     |
| `dark`               | `neutral`     | 9.14:1              | 10.84:1                      | 8.67:1                           | 7.66:1                       | 13.71:1                                    |
| `dark`               | `info`        | 7.55:1              | 8.99:1                       | 8.12:1                           | 7.71:1                       | 8.74:1                                     |
| `dark`               | `success`     | 7.96:1              | 9.50:1                       | 7.55:1                           | 7.87:1                       | 8.97:1                                     |
| `dark`               | `warning`     | 9.37:1              | 11.12:1                      | 8.89:1                           | 7.63:1                       | 8.62:1                                     |
| `dark`               | `destructive` | 5.47:1              | 6.63:1                       | 5.88:1                           | 7.44:1                       | 8.35:1                                     |
| `high-contrast`      | `neutral`     | 8.95:1              | 11.43:1                      | 9.21:1                           | 13.63:1                      | 19.12:1                                    |
| `high-contrast`      | `info`        | 8.89:1              | 11.36:1                      | 9.15:1                           | 13.59:1                      | 15.45:1                                    |
| `high-contrast`      | `success`     | 8.61:1              | 11.05:1                      | 8.86:1                           | 13.35:1                      | 15.10:1                                    |
| `high-contrast`      | `warning`     | 9.06:1              | 11.53:1                      | 9.32:1                           | 13.68:1                      | 15.62:1                                    |
| `high-contrast`      | `destructive` | 9.39:1              | 11.92:1                      | 9.66:1                           | 13.93:1                      | 16.09:1                                    |
| `dark-high-contrast` | `neutral`     | 13.27:1             | 15.53:1                      | 13.10:1                          | 13.02:1                      | 18.32:1                                    |
| `dark-high-contrast` | `info`        | 13.37:1             | 15.60:1                      | 13.19:1                          | 13.04:1                      | 15.86:1                                    |
| `dark-high-contrast` | `success`     | 13.72:1             | 15.93:1                      | 13.54:1                          | 13.11:1                      | 16.05:1                                    |
| `dark-high-contrast` | `warning`     | 13.33:1             | 15.58:1                      | 13.15:1                          | 13.04:1                      | 15.83:1                                    |
| `dark-high-contrast` | `destructive` | 12.90:1             | 15.29:1                      | 12.73:1                          | 12.98:1                      | 15.58:1                                    |

The focus ring (`--focus-ring`) against the surfaces it is drawn on. It needs 3:1 (SC 1.4.11).

| Theme                | Focus ring on `app-bg` | Focus ring on `surface` | Focus ring on `surface-muted` |
| -------------------- | ---------------------- | ----------------------- | ----------------------------- |
| `light`              | 6.97:1                 | 7.55:1                  | 6.55:1                        |
| `dark`               | 7.16:1                 | 7.70:1                  | 8.15:1                        |
| `high-contrast`      | 8.66:1                 | 8.91:1                  | 8.29:1                        |
| `dark-high-contrast` | 12.46:1                | 13.10:1                 | 13.58:1                       |

<!-- /generated:ui-token-contrast -->

Adopter-facing documentation: `packages/ui/README.md` § Design tokens. To override these tokens, see
its "A brand accent" section: it names the six `--accent-*` properties to redeclare in each mode and
leaves every other token inherited. The docs site's Token swatches page shows every colour in every theme.

## The token↔utility bridge (`@theme`)

`tokens.css` declares two `@theme` blocks:

- **`@theme inline { … }`** — the **color bridge**. Each runtime-swappable color property gets a `--color-<name>`
  entry pointing at it: `--color-accent-strong: var(--accent-strong)`. `inline` is load-bearing — it compiles
  `bg-accent-strong` to `background-color: var(--accent-strong)` **directly**, so a runtime theme switch (which
  rewrites `--accent-strong` on `<html>`) is followed instantly. A non-inline block would freeze the value. This is
  the same pattern shadcn/ui uses for its light/dark variables.
- **`@theme { … }`** — the **static scale** (the `text-2xs` size, motion, container breakpoints, shadows
  and layer tiers), literal values, no indirection.

**Token name is the utility name** (north star §2.1): `--color-success-soft` → `bg-success-soft` /
`text-success-soft`; `--text-2xs` → `text-2xs`; `--shadow-raised` → `shadow-raised`. The sizes, spacing and
weights that `tokens.css` does not define (`text-lg`, `p-2`, `font-semibold`) come from Tailwind's own
default theme. Utilities are generated on demand (Tailwind v4 JIT).

**Only the names `tokens.css` bridges exist as utilities.** Each tone is bridged by its suffixed names
(`--color-success-soft`, `--color-success-strong`, …), and there is no bare `--color-success`,
`--color-warning`, `--color-info`, `--color-neutral` or `--color-accent`, so `bg-success` and `bg-accent`
compile to nothing. The bare names that do exist are `--color-destructive`, `--color-overlay` and the
structural ones (`bg-surface`, `text-app-fg`, `border-border`). `pnpm run check:doc-examples` compiles the
classes the docs show against `tokens.css` and fails on one that produces no rule.

Every color key is bridged **verbatim**, with no key renamed, so the arbitrary-value form
`bg-[color:var(--accent-strong)]` and the bridged utility `bg-accent-strong` both resolve to the same property.
`@statebloom/ui`'s radius steps are `--sb-radius-sm/-md/-lg/-xl` (6, 10, 16 and 24px). They are **not** named
`--radius-md`/`--radius-lg`: those are Tailwind's own keys, and redeclaring them would resize every `rounded-md`
and `rounded-lg` in the adopter's app (`packages/ui/styles.test.ts` fails if the shipped stylesheet does). The
bridge adds two new Tailwind radius keys instead, `--radius-control: var(--sb-radius-md)` and
`--radius-surface: var(--sb-radius-lg)`, which give `rounded-control` (buttons, fields, menus, popups) and
`rounded-surface` (cards, dialogs, drawers, panels). The components use only those two spellings, plus
`rounded-[calc(var(--sb-radius-md)-4px)]` for an item nested inside a `p-1` control.

## Color tokens — OKLCH

All color tokens are authored in **OKLCH** (north star §2.2), in every theme. Translucent overlays stay `rgba()`
(alpha, intentionally black-based); radius stays `px`.

**Converting a hex value:** use the Björn Ottosson / CSS Color 4 reference transform (gamma-expand sRGB → linear
→ LMS → OKLab → OKLCH), rounded to L 4dp / C 4dp / H 2dp. The round-trip error is well under 1/255 per channel,
so the converted color is visually identical to the hex. Spot-check anchors: `#ffffff → oklch(1 0 0)`,
`#000000 → oklch(0 0 0)`, `#ff0000 → oklch(0.628 0.2577 29.23)`.

<!-- site:omit -->

### Migrating to a 12-step tonal ramp (ADR-0009) — read this before adding a new color token

> **Originating application only.** This section describes the application `@statebloom/ui` was
> extracted from. The files and mechanisms it names are not in this repository, and `@statebloom/ui`
> ships none of them. The public Tokens page leaves it out.

Each tone has a **12-step OKLCH ramp**: `--{tone}-1` … `--{tone}-12` plus a paired `--{tone}-contrast`
foreground, on a lightness ladder shared by every tone. The ramp steps are declared per theme in the generated
`themes/themes.css` on `:root[data-theme]`. The ramp replaces the 3-slot-per-tone model
(`-soft`/`-strong`/`-contrast` etc.), which an external design review traced several symptoms back to
(dark-mode over-saturation, missing `success`/`warning` solid fills, no formalized ≥3:1 interactive border).
`@statebloom/ui` does not ship the ramp: its tones have the six slots `-soft`, `-soft-border`,
`-soft-text`, `-strong`, `-strong-hover` and `-contrast`.

- **Why 12 steps:** each interactive state gets its own rung with its own contrast guarantee (three
  background weights for resting, hover and pressed; a decorative and a ≥3:1 interactive border; a
  solid fill and its hover; body and emphasis text; two static backgrounds). Twelve also matches
  Radix Colors' scale. Every tone carries the same 12 roles in the same order.
- **The living reference** (per-tone OKLCH values for the application's palettes, the Catppuccin
  re-derivation strategy, the old-name → ramp-step migration map and the per-step contrast checklist) is a
  document of the originating application and is not part of this repository.

**The 3-slot names are an alias layer over the ramp.** `index.css` declares each old name as a `var()` onto a
ramp step (`--accent-soft: var(--accent-3)`, `--accent-strong: var(--accent-9)`, `--hyperlink:
var(--accent-11)`, …), so a theme switch re-points the ramp steps and every old name follows with no component
rewrites. The alias rule is a plain, unlayered `:root` rule, outside the `@layer` scheme below, so no layered
rule can shadow an alias. `{tone}-contrast` is not aliased where it already exists as a `ThemeVariables` key
(`accent`, `danger`, `info`, `neutral`): `themes.css` declares the theme's own literal for it. The 3-slot
names remain usable, and the `@theme inline` bridge below exposes them as utilities.
<!-- /site:omit -->

<!-- site:omit -->

## Typography scale (static `@theme`, `index.css`)

> **Originating application only.** This section describes the application `@statebloom/ui` was
> extracted from. The files and mechanisms it names are not in this repository, and `@statebloom/ui`
> ships none of them. The public Tokens page leaves it out.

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

**Unitless values.** A `rem` line-height inherits into a descendant as a fixed length, while a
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
`styles.entry.css` carries a minimal `@theme` override for exactly those two tokens and omits the rest of the
app ramp: `2xl`/`3xl`/`4xl`/`5xl` have no Tailwind-stock counterpart to reconcile with, and
declaring them would publish surface (a factory would then need `text-2xl` etc. to exist as an island
utility) that nothing uses. Tailwind v4 tree-shakes `@theme` to what the compiled utilities
reference, so an unused override costs nothing at build time, but it is still review and
documentation surface, which is the cost the two-token override avoids.

**`--text-2xs` is published to the island.** `tokens.css` defines `--text-2xs` (0.6875rem) and
`--text-2xs--line-height` in its `@theme` block, so `text-2xs` is a utility in `styles.css`
(`packages/ui/styles.test.ts` asserts it). Its ratio (`1 / 0.6875` ≈ 1.4545) is looser than `--text-xs`'s
(1.333), which reads like a "larger is tighter" violation but is intended: `--text-2xs` and `--text-xs`
share the identical `1rem`/16px line box by design (dense table row rhythm needs one fixed row height
regardless of which of the two sizes a cell uses), so its ratio is whatever `1 / 0.6875` computes to and
is not an independently chosen number. Do not tighten it to look monotonic: that would break the shared line box
it exists for. The other steps this application's scale adds (`2xl` to `5xl`) are not published.

**Adopter overrides win.** The island declares its theme block as
`@layer theme { :where(:root), :where(:host) { … } }`, so an adopter's own `@theme` value wins over
the island's in every load order. That is what makes publishing authored (not stock-Tailwind) `lg`/`xl`
values safe: an adopter's own `lg`/`xl` override still takes effect.
<!-- /site:omit -->

## Typography

`@statebloom/ui` defines one type token of its own, `--text-2xs` (0.6875rem, line-height 1.4545), which
`text-2xs` uses. Every other size, weight and leading comes from Tailwind's default theme, which
`styles.css` includes, except that `styles.css` sets the line-heights of `text-lg` and `text-xl` to
`calc(1.6 / 1.125)` and `calc(1.7 / 1.25)`, tighter than Tailwind's. An adopter's own `@theme` value for
any of them wins in every load order, because the island declares its theme block in
`@layer theme { :where(:root), :where(:host) { … } }`. A hand-written rule that sets
`font-size: var(--text-X)` must also set `line-height: var(--text-X--line-height)`, as the `text-X`
utilities do.

## Type roles

One named typography hierarchy for the shared form primitives (`input`/`combobox`/`slider`/`date-picker`/
`field`/`formClasses`) and the Card primitive's own docs/gallery. It is a **named convention over existing
classes** and adds no new type-scale tokens.

| Role    | Classes                                              | Use                         |
| ------- | ---------------------------------------------------- | --------------------------- |
| `label` | `text-sm font-semibold`                              | Form field labels           |
| `help`  | `text-xs` + `text-text-muted`                        | Field help/description text |
| `error` | `text-xs font-medium` + `text-destructive-soft-text` | Field validation error text |
| `title` | `text-base font-semibold`                            | Card title                  |
| `body`  | `text-sm` + `text-text-muted`                        | Card body text              |

`text-text-muted` is the muted-text utility (`--color-text-muted` → `--text-muted`, `tokens.css`);
`text-destructive-soft-text` is the danger/destructive soft-text utility (`--color-destructive-soft-text`,
shared with `danger-soft-text` per the D4 tone-alias policy below). Both are used by
the `input` and `card` primitives and `packages/view/src/forms/field.ts`.

**No size tokens of its own.** The roles name the existing `text-sm`/`text-xs`/`text-base`,
`font-medium`/`font-semibold` and muted/danger text utilities as one convention.

Card is a generic container (no owned content typography); the `title`/`body` roles are a **documented
convention** for what consumers put inside it (see `card.ts`'s own doc-comment example and the gallery's
Card section). Card enforces none of it in its own rendering logic.

<!-- site:omit -->

## Spacing scale

> **Originating application only.** This section describes the application `@statebloom/ui` was
> extracted from. The files and mechanisms it names are not in this repository, and `@statebloom/ui`
> ships none of them. The public Tokens page leaves it out.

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
tokens and stay put, so compact only makes the layout denser. Primitives (button, input, table, tabs)
respond automatically because they consume Tailwind spacing/size utilities.

**One primitive opts out — `switch`.** Its `h-6` is exactly WCAG 2.2 SC 2.5.8's 24px floor, so it has zero
headroom to shrink, and flooring one axis alone distorts it rather than densifying it. It re-pins `--spacing` on its
own track (`[--spacing:0.25rem]`, one declaration; inheritance carries it to the thumb and the travel) and therefore
renders identically at both densities. The general criterion for exemption, the rejected alternatives (notably a
stack of `min-*` floors, which lands on the same rendering without ever saying so), and the test that enforces it
are in [`design_system_authoring.md` §5l](./design_system_authoring.md). The list is meant to stay very short:
adding to it is a design decision.

**Plumbing** (mirrors the theme axis one-for-one):

- **State**: `src/lib/density.ts` (`DensityId`, `getSavedDensity`/`saveDensity`, the density localStorage key,
  default `comfortable`, `applyDensity`) + `src/lib/app-state/densityStore.ts` (the `densityState` signal + `setDensity`).
- **Pre-paint**: `public/theme-boot.js` sets `data-density` before the bundle parses, so a compact user never sees a
  one-frame comfortable→compact reflow (the same anti-FOUC posture as its `data-theme` attribute write).
- **Settings**: a Density dropdown in the preferences card (`SettingsViewElement`, wired by `mountSettingsView`).
- **Gallery**: `gallery.html?density=compact` pins the axis, mirroring `?theme=`. No check in this
  repository renders the compact density: `examples/gallery` reads `?theme=` only, and
  `pnpm check:gallery` has no screenshot or density pass.

**One non-CSS case — virtual-list row heights.** The headless virtual list (`packages/view/src/virtual-list.ts`)
sets each row's height + `translateY` from a fixed **JS pixel number**, which can't ride a CSS var. Those constants
flow through `scaleRowHeight()` (same 0.8× ratio, `COMPACT_SPACING_RATIO` — keep it in sync with the CSS above). It is
read at **mount** time, so an already-mounted grid picks up a density change on its next navigation/mount; the CSS
spacing/padding it contains updates instantly. In practice this is seamless because density is changed from the
Settings view, a separate route from every grid.
<!-- /site:omit -->

<!-- site:omit -->

## Cascade layers

> **Originating application only.** This section describes the application `@statebloom/ui` was
> extracted from. The files and mechanisms it names are not in this repository, and `@statebloom/ui`
> ships none of them. The public Tokens page leaves it out.

`index.css` declares `@layer tokens, base, primitives, app, overrides;` (north star §2.3). These are the design
system's **own** semantic layers, orthogonal to Tailwind's internal `theme/base/components/utilities` (declared by
`@import 'tailwindcss'`): `tokens` = the `@theme` custom properties (lowest); `primitives` = reusable StateBloom
component styles; `app` = app-specific styling; `overrides` = the escape hatch that wins without
`!important`. `primitives`, `app` and `overrides` carry no rules in `index.css`. The grid-state styles live in
Tailwind's `components` layer so utility classes keep overriding them.
<!-- /site:omit -->

## Cascade layers in the island stylesheet

`styles.css` declares `@layer theme, statebloom.base, statebloom.components;`. Tailwind's theme (and
`tokens.css`, which is inlined into it) is in `theme`, the `box-sizing` reset is in `statebloom.base`, and every
utility class is in `statebloom.components`. These are layers of the shipped stylesheet only. An unlayered
rule of your own beats all of them, whatever the load order, and a statement you place before the stylesheet
(`@layer reset, theme, statebloom, overrides;`) can order your layers around them. `tokens.css` imported on its
own declares no layers: every selector in it has zero specificity, so a `:root` override of yours wins.
`packages/ui/README.md` § "No-build / island styling" has the details.

## Semantic tone roles (D4)

The **generic-layer tone vocabulary is the industry norm** (north star §1): `neutral` / `info` / `success` /
`warning` / `destructive`.

- **`destructive`** is an **alias** over the `danger-*` family
  (`--color-destructive: var(--danger-strong)`, etc.): the market-normal spelling, with no color values of its
  own. `danger-*` stays for continuity with existing consumers. Per D4, `destructive`/`danger` are
  reserved for destructive **actions** (delete, revoke) and form validation — an affordance, **never** a
  status-of-work verdict.
- **`success`/`warning`** are bridged as-is.
- **`info` and `neutral`** are first-class OKLCH families (`--info-*`/`--neutral-*`) in every theme; neither
  is an alias. Their values are on the docs site's Token swatches page.
- **`attention` / `change`** exist only in the originating application's styled layer (theme-level,
  non-verdict emphasis). They are **not** renames of `danger-*`/`warning-*`, and `@statebloom/ui` defines
  neither.

<!-- site:omit -->

## The `info` + `neutral` tone families

> **Originating application only.** This section describes the application `@statebloom/ui` was
> extracted from. The files and mechanisms it names are not in this repository, and `@statebloom/ui`
> ships none of them. The public Tokens page leaves it out.

`info` and `neutral` complete the five industry-norm generic tones (design_system_authoring.md §1) alongside
`success`/`warning`/`destructive`. No other token maps to them: `accent` is a brand affordance and
the surface/border/text families are structural grays, so none of them is a status tone. Both are
perceptual OKLCH families with **their own values** (neither is an alias), in `ThemeVariables` and every theme object,
bridged verbatim through the `@theme inline` block. In the originating application a bare
`--color-info`/`--color-neutral` also aliases each tone's `-strong` variant. `@statebloom/ui` bridges only the
suffixed names, so `bg-info` and `bg-neutral` are not utilities there; use `bg-info-strong` and
`bg-neutral-strong`.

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

**Values (OKLCH).** `-strong` = `-soft-text` in the host app's dark themes below (a light chip color doubling as
the solid fill, exactly as `danger-*` does); `-contrast` is the light-on-strong (light themes) / dark-on-strong
(dark themes) foreground. `@statebloom/ui`'s own `dark` theme follows the ladder described under "A third home"
above.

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
<!-- /site:omit -->

<!-- site:omit -->

## Enforcement policy (D3)

> **Contributors only.** This section describes how this repository checks and demonstrates its
> tokens. The public Tokens page leaves it out.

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

- **Palette color** — raw Tailwind palette-color utilities, per rule 1 above, including `black` and
  `white` (`bg-black/40`; the modal scrim is `bg-overlay`).
- **Focus-ring width** — a numeric `ring-*` or `outline-*` width under a focus variant
  (`focus-visible:ring-2`); focus indicators use `ring-focus` / `outline-focus`
  (`--focus-ring-width`). Test files are exempt.
- **Class constants** — `BTN_*`/`CARD_*`/`BADGE_*` class constants (ad-hoc substitutes for the shared
  primitives). In a host app's changed files, a file that already carried one keeps it.
- **Inline `<svg>`** — inline `<svg>` markup, with the same allowance for a host app's files; icons come from the
  shared registry via `icon('Name', opts)`. Exempt by role: the
  registries themselves (the host app's `ui/icon.ts`, `packages/view/src/icon.ts`), the data-driven
  polyline primitive `packages/ui/src/sparkline.ts`, and `*.test.ts` files (a11y/render tests assert against
  rendered `<svg>` output).
- **z-index** — raw `z-*` / `z-[...]` utilities outside the six named layer tiers below.
- **Theme key** — a named `z-<name>` or `shadow-<name>` class (with or without a variant) that
  compiles to nothing. The guard compiles every such class in shipped source with Tailwind, against
  Tailwind's default theme plus `packages/ui/tokens.css`, and fails when there is no rule, which
  happens when no `--z-index-<name>` or `--shadow-<name>` key exists. `packages/ui/styles.test.ts`
  checks the same classes against the compiled `styles.css`.
- **Logical properties** — physical `ml-*`/`mr-*`/`pl-*`/`pr-*` utilities in the primitive layer
  (the host app's `ui` layer and `packages/ui/src`); use `ms-*`/`me-*`/`ps-*`/`pe-*`.
  `packages/view/src` is excluded: it is headless behaviour and holds no styled primitives.

Every check matches against comment-blanked source (the comment/string-aware scanner in
`scripts/lib/blank-js-comments.mjs`, shared with `check-html-sinks.mjs`), so a comment that merely
_describes_ a banned pattern is not a violation. Every check has a negative control, a planted violation the
guard must fail on (`pnpm run test:guards`).

The guard does **not** flag an arbitrary `bg-[color:var(--…)]` where a bridged utility exists, and does not
enforce the `@layer` order.
<!-- /site:omit -->

<!-- site:omit -->

## Verifying the bridge

> **Originating application only.** This section describes the application `@statebloom/ui` was
> extracted from. The files and mechanisms it names are not in this repository, and `@statebloom/ui`
> ships none of them. The public Tokens page leaves it out.

```sh
# build the host app (its web bundle)
# then, in a file, use e.g. `class="bg-success-soft text-lg p-2 bg-destructive"` and rebuild —
# the utilities appear in dist/assets/index-*.css referencing the right custom properties.
```

<!-- /site:omit -->

## Layer (z-index) + elevation (shadow) scale

Static, non-per-theme axes — same reasoning as typography/spacing: stacking order and shadow depth don't vary by
theme, so both are declared once in the `@theme` block of `tokens.css`.

### Layer tiers (`--z-index-*` → `z-<name>`)

Six named tiers, ascending, with a single clear total order. `@statebloom/ui` defines all six in
`packages/ui/tokens.json` (the `layer` group), so `tokens.css` and `styles.css` carry the same values:

| Tier      | Value        | Role                                                                                        |
| --------- | ------------ | ------------------------------------------------------------------------------------------- |
| `base`    | `0`          | Default document flow / explicitly-backgrounded decoration with no stacking need of its own |
| `raised`  | `10`         | Small, **local** stacking above immediate sibling content only — never a page-level overlay |
| `sticky`  | `30`         | Content pinned in normal page flow via `position: sticky`                                   |
| `overlay` | `50`         | Page-level overlays: scrims, panels, dropdowns, floating toolbars/notices                   |
| `toast`   | `100`        | Transient notifications — must win over `overlay`                                           |
| `dev`     | `2147483000` | Devtools/debug-only overlays — far above every app tier so a debugging aid is never hidden  |

`base < raised < sticky < overlay < toast < dev`.

**Why these values.** `raised`, `overlay` and `toast` keep the values the primitives shipped with.
`sticky` at 30 sits 20 from each neighbour, so a host can add a tier between `raised` and
`sticky` or between `sticky` and `overlay` without renumbering. `dev` is 2147483000, 647 below the
largest 32-bit z-index, because a debugging aid has to stay above host code that sets its own
`z-[9999]` outside this scale; it is also the value `@statebloom/devtools` falls back to when
`--z-index-dev` is not defined, so its panels stack the same with or without `tokens.css`. The
devtools panels are plain CSS injected at runtime (they use no Tailwind classes), so they read
`var(--z-index-dev, 2147483000)` rather than the `z-dev` utility.

**Native `<dialog>` and the top layer.** `OverlayElement` (the modal element `dialog()` and `drawer()` build on) calls `.showModal()`, which renders the dialog in the browser's **top
layer**, a distinct stacking structure defined by the HTML/CSS spec, entirely separate from the normal z-index
stacking context tree. A top-layer element always paints above every element in ordinary stacking contexts,
**regardless of z-index value**, and this cannot be overridden by giving something a bigger number. There is
therefore **no token for it**: assigning one would misrepresent it as another rung on this ladder, when
structurally it sits **above `dev` and everything else, unconditionally**. Treat the top layer as an implicit
tier above `dev` that CSS does not name.

### Elevation (shadow) tokens (`--shadow-*` → `shadow-<name>`)

Four tokens, all defined in `packages/ui/tokens.json` (the `shadow` group), named after the **same tiers** they
conceptually pair with, and deliberately **not** `sm/md/lg/xl`, which would silently override Tailwind's own
built-in shadow scale (`shadow-sm`/`shadow-md`/`shadow-lg`) that existing components use:

| Token              | Pairs with tier | Reasoning                                                              |
| ------------------ | --------------- | ---------------------------------------------------------------------- |
| `--shadow-raised`  | `raised`        | Subtle local lift — smallest step, close to Tailwind's own `shadow-sm` |
| `--shadow-sticky`  | `sticky`        | A whisper of separation below a pinned header                          |
| `--shadow-overlay` | `overlay`       | Clear depth for a page-level panel/dropdown/toolbar                    |
| `--shadow-toast`   | `toast`         | Deepest, most diffuse — a toast floats highest and most separated      |

`base` and `dev` intentionally have **no** shadow token: `base` content is flush with the page (Tailwind's own
`shadow-none` covers an explicit reset), and the dev inspector keeps its own bespoke `box-shadow` in
`dev/inspector.css`, a debug-only affordance that is not part of the shared design language.

**Adoption.** Existing `shadow-sm`/`shadow-md`/`shadow-lg` usages are Tailwind's own tokenized shadow scale and
contain no magic numbers, so they are not a rule violation; move a component to the tier-named token when it is next
touched, per design_system_authoring.md's "smallest API that works" philosophy. The shared primitives use the tier
tokens: **card** (`shadow-raised`), the **date-picker** popover and **combobox** listbox (`z-overlay` +
`shadow-overlay`), and the **toast** card (`z-toast` + `shadow-toast`). See "Dark-mode elevation policy:
border-led" below for why each of them keeps its border.

### Dark-mode elevation policy: border-led

The four `--shadow-*` tokens above are a **single literal value per tier** and carry no per-theme data: unlike the color
tokens, they are declared once in `tokens.css`'s `@theme` block and do not vary across the light,
dark, high-contrast and Catppuccin themes. A `rgb(0 0 0 / X)` shadow has good contrast composited over a light canvas and very
little over an already near-black dark canvas, so the shadow all but disappears in dark themes.

What keeps an elevated surface legible in dark themes is a **border**. Each of the four shared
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

### Verifying the utilities

`pnpm run check:design-tokens` compiles every named `z-<name>` and `shadow-<name>` class in shipped source
with Tailwind against `tokens.css` and fails on one that produces no rule. `pnpm run check:doc-examples`
does the same for the utility classes the docs show.

<!-- site:omit -->

## Component gallery

> **Contributors only.** This section describes how this repository checks and demonstrates its
> tokens. The public Tokens page leaves it out.

Visual QA infrastructure: a standalone route for rendering isolated owned primitives outside the full app, plus a
Playwright suite that screenshots them across the theme matrix, axe-scans them, and checks overlay focus
containment + `prefers-reduced-motion`. This section is the "how do I add to it" reference.

### Vehicle (D9): a second Vite HTML entry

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
     changes naming only and leaves chunking alone, so `dev/inspector.css` stays out of the production bundle
     (`grep -c sb-inspector dist/assets/index-*.css` → `0`).

**The gallery never calls `createApp()` and mounts zero `mount*` controllers.** Those need routing, the store,
and auth to boot. The gallery only renders elements that can construct and render standalone.

### Theme matrix (D10)

`gallery.html?theme=<id>` selects one of the six gallery themes (`default`, `latte`, `frappe`, `macchiato`,
`mocha`, `high-contrast`; D10's "catppuccin-mocha" is this registry's `mocha`), applied via the real `applyTheme()` (setting
`data-theme`, resolved by the linked `themes.css`) before the gallery mounts its entries.

The **composed-surfaces tier** (D10: `default` + `mocha` only) is scaffolded but empty: `gallery.html`'s
`composed-surfaces` section renders an explanatory empty state. This repository has no screenshot test
for it.

### Determinism

`src/gallery/main.ts` sets `[data-e2e-mode='true']` on `<html>` unconditionally, the same mechanism
`index.css` uses to zero out animation/transition durations for the app's own E2E suite. The gallery route
has no live experience to preserve motion for, so this is always on and never env-gated.

### Testing (`pnpm check:gallery`)

`scripts/check-gallery.mjs` (`pnpm check:gallery`, run in CI by the `gallery` job, one runner per
engine, and in WebKit on macOS by the `macos-webkit-keyboard-on` and `macos-webkit-keyboard-off`
jobs) builds `examples/gallery`, serves its `dist/` and
loads it in headless Chromium, Firefox and WebKit. Every check below runs in each engine. Its header
comment is the full description. It checks:

- **Axe**, in each of the eight gallery themes, on the page and again with each overlay open that a
  `data-gallery-open` trigger opens: WCAG 2.0, 2.1 and 2.2 A and AA rules, `color-contrast` included.
  Accepted violations are in `scripts/gallery-axe-exceptions.json`.
- **Reflow**: the light theme does not scroll horizontally at 320 CSS px.
- **Forced-colors focus**: with forced colors emulated, every control that Tab reaches on the page
  and inside each open overlay draws a computed focus outline (see "Focus indicators" below).
- **Target size**: every visible, enabled interactive element on the page and in each open overlay
  measures at least 24 by 24 CSS px, or has a `<label>` that does (SC 2.5.8).
- **Text spacing**: with SC 1.4.12's line, letter, word and paragraph spacing applied over the
  page's styles, no text is cut off by an `overflow: hidden` or `clip` box, or overlaps other text,
  where it was not before.
- **Keyboard**: Tab from the top of the page to the end finds no stop without a visible focus
  indicator, outside the viewport or second inside one composite widget, no focus on `<body>` before
  the end and no trap. Each overlay is opened with its pattern's key; focus must land in it, Tab
  must cycle inside a modal one, Escape must return focus to the trigger, and a non-modal one must
  close when Tab leaves it. The Tab walk and the containment check are `tabWalk` and
  `expectFocusContained` from `@statebloom/testing`.

A failure that another open issue owns, and a target-size exception that SC 2.5.8 allows, is listed
in `scripts/gallery-check-exceptions.json` with the issue number or the exception and a reason. An
entry with `"when": "macos-default-tab"` applies only to WebKit on macOS with the system's keyboard
navigation off, where Safari's Tab skips buttons and links. The list currently has no such entry. In a full run an entry that matches
nothing fails, so the list shrinks as those issues are fixed.

This repository has no screenshot (visual-regression) test: no committed baselines, no
`toHaveScreenshot()`, and no gate that ties a token change to a baseline update. A change that moves
pixels without failing one of the checks above is caught only in review. jsdom and happy-dom have no
layout engine, so a unit test cannot stand in for any of these checks.

### Adding a new primitive to the gallery

Add one file, `examples/gallery/src/sections/<id>.ts`, as "Adding a section" in
`examples/gallery/README.md` describes. Every file in that directory is rendered and checked; there
is no list to update. Give each control that opens an overlay a `data-gallery-open` attribute (and
`data-gallery-close` when Escape does not close the overlay) so that `pnpm check:gallery` opens it.
To check one section quickly: `pnpm check:gallery --browser chromium --section <id> --theme light`.
<!-- /site:omit -->

## Forced-colors policy

StateBloom is authored for `forced-colors: active` (Windows High Contrast and equivalents), not only tested for
it: each covered component carries an explicit forced-colors rule. `pnpm check:gallery` renders the
gallery with forced colors emulated and checks the focus outline of every control Tab reaches (see
"Focus indicators," below); the state channels are checked by unit tests of the classes each component
emits, and no browser check renders them. This section is the policy; the implementation lives at the
call sites cited below and in no single central file (see "Where the rules live," below).

### What forced-colors actually does

`forced-colors: active` replaces the author's palette wholesale: `background-
color`, `color`, non-`SystemColor` `border-color`, and `box-shadow` all resolve to a small, fixed
system palette, regardless of the app's own `--*` theme tokens. Every ADR-0008 `data-*` state that
is styled as a pure background/border color swap — `data-selected`, `data-invalid`, `data-disabled`,
`data-dragging`, and every tone's `-soft`/`-soft-border`/`-soft-text` triplet — collapses to
indistinguishable system colors unless it also carries a channel the UA does not override.

### The channels that survive (the policy)

| Channel                                                                | Survives because                                                                                                                                                                                                                    | Used for                                                                                     |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `outline-style` + an explicit `SystemColor` keyword on `outline-color` | `outline` is a distinct CSS property from `box-shadow` (which forced-colors suppresses to `none`), and an author-specified `SystemColor` value (`Highlight`, `GrayText`, …) is a REQUEST for a system color and so never overridden | Selection (`data-selected`), roving cursor, drag (`data-dragging`), focus (see below)        |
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

### Focus indicators (AC4): system-color-aware

Most focus styling in this codebase is `focus-visible:ring-focus focus-visible:ring-focus-ring`
(Tailwind's `ring-*`, a `box-shadow`), exactly the property forced-colors suppresses, so those rings
vanish under forced-colors rather than degrading to a system color. Every focusable control in
`@statebloom/ui` and `@statebloom/view` therefore pairs its ring with `focus:outline-hidden` or
`focus-visible:outline-hidden`, never `outline-none`. Tailwind v4's `outline-hidden` sets
`outline-style: none` in normal rendering and, inside `@media (forced-colors: active)`,
`outline: 2px solid transparent; outline-offset: 2px`. Forced colors repaint that transparent
outline in a system color, so the focused control keeps a visible outline with no stylesheet of
your own. `outline-none` sets `outline-style: none` in forced colors too, which leaves a
ring-only control with no focus indicator at all.

`pnpm check:gallery` checks this in Chromium, Firefox and WebKit with forced colors emulated: it
presses Tab through the gallery page and through every overlay a `data-gallery-open` trigger opens,
and fails on any focused control whose computed `outline-style` is `none` or whose `outline-width`
is 0.

### Where the rules live (and why)

StateBloom has two component shapes, and each carries its forced-colors rules differently:

- **`@statebloom/ui` primitives that bake in their own default look** (`input.ts`, `slider.ts`,
  `date-picker.ts`, `badge.ts`, `card.ts`, `errorState.ts`, and `@statebloom/view`'s
  `toaster-element.ts`) carry their `forced-colors:` Tailwind classes **inline, in the same class
  string as the state they extend** — co-located with the normal-mode styling, and shipped in the
  package's own `dist/*.js` output. An adopter therefore gets forced-colors support without writing a
  rule, the focus outline included (`outline-hidden`, above): it travels with the component and needs no
  stylesheet.
  (`badge.ts`/`card.ts` share one small map, `packages/ui/src/tone-forced-colors.ts`, since they key off
  the same 5-value `tone` union. The same map also carries the identical cues under Tailwind's built-in
  `print:` variant, written as full literal classes so Tailwind's scanner emits them; no
  `print-color-adjust`, no custom variant.)
- **Headless primitives that ship zero CSS by design** (virtual-list's `data-selected`/`data-cursor`
  rows, and the compound controls `radio-group.ts`/`toggle-group.ts`/`accordion.ts`, which have no
  baked class strings at all) get their forced-colors rules where their normal-mode reference styling
  lives. In this repository that is the gallery's own stylesheet; an adopter of the bare headless
  primitive writes the equivalent rule against their own tokens, as they do for the normal look.
- **Tabs is a hybrid**: `tabs.ts` itself bakes in no default class at all
  (`TabsConfiguration.tabClass` is fully consumer-supplied), so its forced-colors treatment is in the
  classes the adopter supplies.

### `forced-color-adjust` (AC5) — used nowhere, on purpose

`forced-color-adjust: none` opts an element out of the user's chosen palette. That is occasionally correct
(e.g. a color swatch whose entire purpose is the color) and almost always wrong. None of the covered components
has a case where the author's color is the subject matter rather than decoration, so **there is no use site**:
every rule adds a non-color channel instead of opting out of forced-colors. A change that reaches for
`forced-color-adjust` needs its own inline comment justifying the specific exception.

### What's covered, and what isn't

Covered (policy + implementation + a unit assertion on the emitted classes, per component): tabs (selected,
disabled), input (invalid), virtual-list rows (selected, cursor), date-picker (selected day,
invalid trigger), slider (dragging), the compound controls radio-group/toggle-group/accordion
(disabled, and radio-group/toggle-group's checked/pressed equivalent of "selected"), and the
status surfaces: badge, card (both via the shared tone table), error-state (both variants), and
toast (error/success). No browser check in this repository renders these states under forced colors;
`pnpm check:gallery`'s forced-colors pass covers the focus outline only.

Not covered: accordion's own open/closed `data-state`, and any component not listed above.
