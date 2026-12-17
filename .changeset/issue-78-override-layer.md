---
'@statebloom/ui': minor
---

**Breaking:** `styles.css`, the no-build island stylesheet, now starts with
`@layer theme, statebloom.base, statebloom.components;` and puts every utility class in
`statebloom.components` and its `box-sizing` rule in `statebloom.base` (the theme tokens stay in
`theme`). A page's own CSS outside any layer now beats the primitives' utilities whatever its
specificity and whichever stylesheet loads first, so a plain-CSS override on a component hook (an
element name, a `data-*` attribute, a `:state()`, or your own class passed through `class`) works
without `!important`, also against a state-keyed look such as `data-[state=checked]:bg-…`. The same
holds for a site-wide element rule such as `button { padding: 0 }`, which used to lose to the
utilities. Migration: if your page's own element CSS now restyles a component, declare
`@layer site, theme, statebloom;` before both stylesheets and import that CSS into `site`
(`@import url('/site.css') layer(site);`). The `date-picker` trigger's and the `slider` track's
`class` option now merges through `cn`, so with `@statebloom/ui/merge` loaded a conflicting class
replaces the default (`class: 'min-h-12'` drops `min-h-10`) instead of both staying. The README
and the overrides page state when a `class` override wins (#78).
