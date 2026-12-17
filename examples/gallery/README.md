# gallery

The StateBloom component gallery: one page that renders the primitives of `@statebloom/ui` with
their variants, sizes, tones and states. It loads the package's prebuilt `styles.css` and the
optional `themes/catppuccin.css`, which is what an install of the package gives, so a primitive
looks here as it looks in a consumer's page. The docs site embeds the built page at
`/components/`, with a theme switcher.

The page reads `?theme=<id>` and sets `data-theme` on `<html>` before the first paint
(`public/theme.js`). The ids are `system`, `light`, `dark`, `high-contrast`,
`dark-high-contrast`, `latte`, `frappe`, `macchiato` and `mocha`; a missing or unknown id means
`system`, which follows the operating system.

It is a private workspace package; nothing here is published.

## Run and build

From the repository root, with the workspace packages built (`pnpm build`, or
`pnpm --filter gallery... run build` for the gallery and what it depends on):

```bash
pnpm --filter gallery run dev     # Vite dev server; open the printed URL, add ?theme=mocha to switch theme
pnpm --filter gallery run build   # type-check, then build to examples/gallery/dist/
pnpm --filter gallery run test    # unit tests (Vitest, no browser)
```

The build uses relative asset URLs, so `dist/` works from any directory of a static server.
`pnpm build:site` builds the gallery with its workspace dependencies and copies `dist/` to
`site/public/gallery/` (`site/scripts/sync-gallery.mjs`) before the Astro build.

## Files

| Path                | What it is                                                                                      |
| ------------------- | ----------------------------------------------------------------------------------------------- |
| `index.html`        | The page: `<title>`, the `<h1>`, the skip link and the `nav` and `main` landmarks.              |
| `public/theme.js`   | Applies `?theme=` before the first paint. A classic script, so it runs before the body renders. |
| `src/main.ts`       | Loads the stylesheets, then renders the table of contents and one `<section>` per section file. |
| `src/catalog.ts`    | Finds the section files (`import.meta.glob`) and orders them: by group, then by title.          |
| `src/section.ts`    | The `GallerySection` and `GalleryGroup` types.                                                  |
| `src/icons.ts`      | The icon catalog the sections draw from (see "Icons").                                          |
| `src/gallery.css`   | Page layout and the layout helper classes for demos. Plain CSS, coloured from the tokens.       |
| `src/sections/*.ts` | One file per primitive.                                                                         |

## Adding a section

A section is one file, `src/sections/<id>.ts`, that exports a constant named `section`. There is no
list to edit: every file in `src/sections/` is found and rendered. Only section files go in that
directory; put a helper shared by two sections in `src/`.

### The type

```ts
import type { TemplateResult } from '@statebloom/view/view';

export type GalleryGroup =
  | 'Actions'
  | 'Forms'
  | 'Selection'
  | 'Overlays'
  | 'Navigation'
  | 'Data display'
  | 'Feedback'
  | 'Layout';

export interface GallerySection {
  readonly id: string; // kebab-case, unique, equal to the file name and the module name
  readonly title: string; // the section heading: 'Radio card'
  readonly group: GalleryGroup;
  readonly module: string; // the import specifier: '@statebloom/ui/radio-card'
  readonly summary: string; // one sentence saying what the primitive is
  render(): TemplateResult; // called once; returns the demo
}
```

- `id` is the file name without `.ts` and the module name in `@statebloom/ui/<module>` (the
  "Module / subpath" column of the table in `packages/ui/README.md`): `button`, `radio-card`,
  `date-picker`. When the module name is camelCase (`emptyState`, `errorState`), the id and the file
  name are its kebab-case form (`empty-state`) and `module` keeps the camelCase specifier. It becomes the `<section>`'s `id`, its `data-testid` (`gallery.section.<id>`) and
  the table of contents link, so it must be unique.
- `group` decides where the section appears. Groups appear in the order of the union above; within a
  group sections are sorted by `title`.
- `module` is the specifier a reader copies, starting with `@statebloom/`. A primitive from
  `@statebloom/view` uses its entry point, for example `@statebloom/view/overlays`.
- `render()` is called once, after the page frame is in the document. It returns one
  `TemplateResult`. It may create signals (`signal` from `@statebloom/view/view`) and close over them
  for interactive state; the template re-renders through bindings as usual.

The class `gallery-error` is reserved for the shell's section-failure state. A demo must not use it.

### A template-function primitive

`src/sections/button.ts` is the complete example. The shape:

```ts
import { badge } from '@statebloom/ui/badge';
import { html } from '@statebloom/view/view';
import type { GallerySection } from '../section.js';

export const section: GallerySection = {
  id: 'badge',
  title: 'Badge',
  group: 'Data display',
  module: '@statebloom/ui/badge',
  summary: 'A short status label in five tones.',
  render: () =>
    html`<div class="gallery-stack">
      <h3 class="gallery-label">Tones</h3>
      <div class="gallery-row">${badge({ tone: 'success' }, 'Active')} …</div>
    </div>`,
};
```

Import from the primitive's subpath (`@statebloom/ui/badge`), not the package root, and import
`html` and the other template helpers from `@statebloom/view/view`. Imports use the `.js` suffix
for local files (`../section.js`).

### A custom-element primitive and where `define*()` goes

`src/sections/input.ts` is the complete example. Element primitives (the "element" kind in
`packages/ui/README.md`) are inert until registered. Call the module's `define*()` with no
argument as the first statement of `render()`, then use the default tag and set `.configuration`
as a property binding:

```ts
import { defineSwitch, type SwitchConfiguration } from '@statebloom/ui/switch';

render: () => {
  defineSwitch(); // registers <sb-switch>
  return html`<sb-switch .configuration=${configuration}></sb-switch>`;
},
```

Why there:

- `render()` runs before its template is put in the document, so the element is defined before it
  is created.
- The `define*()` functions register through `@statebloom/view`'s `defineElement`, which does
  nothing when the same tag is already registered to the same class. Two sections that show one
  element (a form section showing `<sb-input>` beside the input section) can each call
  `defineInput()`. Never call `customElements.define` yourself and never pass a tag: a second
  tag for the same class is a registration error.
- A registration that throws is caught with the rest of `render()`: that section shows an error,
  the others still render. At the top level of the module it would stop the whole page. Keeping
  module evaluation free of side effects also lets the unit test import every section.

### What a demo shows

- The primitive's real options: each variant, size and tone it has, and each state it supports
  (disabled, invalid, loading, checked, selected, empty, error…). Group them under small headings
  (`<h3 class="gallery-label">Sizes</h3>`). Use `<h3>` only: the section heading is the `<h2>`.
- Realistic, neutral content: "Save", "Full name", "Research", "ada@example.com". No lorem ipsum, no
  product or brand names.
- Nothing from the network: no remote images, fonts, scripts or `fetch`. An avatar demo uses its
  initials fallback, or a `data:` URL.

### Accessible names

Every interactive control has an accessible name: visible text, a `label` in the configuration of an
element primitive, or `ariaLabel` (or the primitive's equivalent option) for an icon-only button.
A demo field never omits its label to save space; use the primitive's `hideLabel` option if it has
one. Element ids must be unique on the page: let the primitives generate theirs, and if you need an
id of your own, prefix it with the section id (`switch-notifications`).

### Overlay triggers: `data-gallery-open`

Give every control that opens an overlay the attribute `data-gallery-open`: the button that opens a
dialog, drawer, menu, select, popover or toast, the trigger of a tooltip and the target area of a
context menu. The browser check operates each one, expects a new overlay to appear, runs axe on the
trigger's section and on every element the overlay added (wherever it is in the document), then
presses Escape and expects it to close. For a button template, pass it through `attrs`:

```ts
button({ attrs: { 'data-gallery-open': '' }, on: { click: () => open() } }, 'Delete project…');
```

For markup you write yourself, put the attribute on the trigger element:
`<button data-gallery-open …>`. Controls that do not open an overlay must not carry it.

The value says how the check operates the trigger:

| Value         | The check       | For                                                |
| ------------- | --------------- | -------------------------------------------------- |
| empty         | clicks it       | a dialog, drawer, menu, select, popover, toast     |
| `focus`       | focuses it      | a tooltip, which opens on hover and keyboard focus |
| `contextmenu` | right-clicks it | a context menu's target area                       |

An overlay that Escape does not close, such as a toast, names the button that closes it: put
`data-gallery-close="<accessible name>"` on the trigger, for example
`data-gallery-close="Dismiss"`. The check then clicks the button with that name inside the open
overlay instead of pressing Escape, and still expects the overlay to close.

An overlay that also closes itself on a timer, such as a toast, needs a duration far longer than the
check takes, so a slow machine cannot lose it first: the toasts the check opens in
`src/sections/toast.ts` stay 20 seconds. A demo of the default duration goes on a control without
`data-gallery-open`, beside a checked control that opens the same overlay.

### Styling: only classes the package emits

This app does not run Tailwind. The only utility classes that exist on the page are the ones in
`@statebloom/ui/styles.css`, which holds exactly the classes the package's factories and class
functions emit. A Tailwind class written in a demo (`mt-4`, `grid-cols-3`, `text-red-500`) has no
rule and silently does nothing. Do not add `style` attributes either: the page works under a
`style-src 'self'` policy, as the package does.

- To style a primitive, use its options (`variant`, `size`, `tone`…). A `class` option is for
  classes the package already emits.
- For a class function primitive (`radioCardClass`, `segmentedItemClass`…), apply the returned
  string to your own markup: `<label class=${radioCardClass()}>`.
- To arrange a demo, use the layout helpers in `src/gallery.css`:

| Class            | Use                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------ |
| `gallery-stack`  | A column with a 1rem gap: the groups of a demo, or a `gallery-label` above its row.        |
| `gallery-row`    | A wrapping row of controls with a 0.75rem gap, centred vertically.                         |
| `gallery-grid`   | Equal cells at least 16rem wide, as many per line as fit; one per line on a narrow screen. |
| `gallery-narrow` | Caps a full-width control (a text field, a card, a list) at 24rem.                         |
| `gallery-label`  | The small muted heading above a group of examples; put it on an `<h3>`.                    |

They combine: `<div class="gallery-stack gallery-narrow">`. If a demo needs a layout these do not
cover, add a `gallery-*` class to `src/gallery.css` and to this table; colour it only from the
tokens (`var(--app-fg)`, `var(--border)`, `var(--surface)`…) so it follows every theme.

### Icons

`@statebloom/ui` names its icons by string and ships none. The gallery supplies a small catalog in
`src/icons.ts` (`Download`, `Plus`, `User`, `Calendar`, `ArrowLeft`, `ArrowRight`), registered once
by `src/main.ts` before any section renders. A section uses one with `icon` from
`@statebloom/view/view`, as a child of the primitive that takes content:

```ts
import { icon } from '@statebloom/view/view';

button({}, icon('Download', { size: 'sm' }), 'Export'); // beside a visible label: decorative
button({ ariaLabel: 'Add item' }, icon('Plus', { size: 'sm' })); // alone: the button carries the name
```

To add a glyph, draw it on a 24 by 24 grid with `currentColor` strokes and add it to
`registerGalleryIcons()`. Register an arrow that points along the reading direction as
`{ directional: true, fragment }` so it mirrors under right-to-left. Do not call `registerIcons`
in a section: an unregistered name renders an empty icon and a diagnostic.

### Checking one section

1. `pnpm --filter gallery run test`: checks that every section file exports a `section` whose `id`
   equals its file name, ids are unique, `group` is a valid group and `module` starts with
   `@statebloom/`. It does not render the demos.
2. `pnpm --filter gallery run build`: type-checks every section against `GallerySection` and the
   primitive's options.
3. `pnpm --filter gallery run dev`, then open `http://localhost:5173/#<id>` (the port Vite prints),
   with `?theme=dark` and `?theme=mocha` before the `#` to see other themes. A section that throws
   shows "This section failed to render" in place of its demo and logs the error in the console.
   Check that the console is empty, Tab through the demo and see a focus ring on each control, and
   open each `data-gallery-open` trigger the way its value says and close the overlay with Escape
   or its `data-gallery-close` button.

## Checking

`pnpm check:gallery` (from the repository root) builds the gallery, serves `dist/` and loads it in
headless Chromium once per theme. It fails when a theme does not apply, a section file does not
render or shows the error state, the page logs an error or requests another origin, the page scrolls
horizontally at 320 CSS px, axe finds a WCAG 2.0, 2.1 or 2.2 A/AA violation on the page or inside
an overlay opened by a `data-gallery-open` trigger, or such an overlay does not open, or does not
close on Escape (or on its `data-gallery-close` button). It needs Chromium
(`pnpm exec playwright install chromium`) and CI runs it.

To check one section quickly while you write it:

```bash
pnpm check:gallery --section <id> --theme light
```

`--section` and `--theme` take comma-separated lists; `--skip-build` reuses the existing `dist/`.
A violation that is accepted for now goes in `scripts/gallery-axe-exceptions.json` as
`{ rule, section, themes?, target?, reason }`; an entry that no longer matches fails the full run.
