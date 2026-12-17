---
'@statebloom/ui': minor
---

`tokens.json` and `tokens.css` now define the full layer scale: `--z-index-base` (0),
`--z-index-sticky` (30) and `--z-index-dev` (2147483000) beside the existing `--z-index-raised`
(10), `--z-index-overlay` (50) and `--z-index-toast` (100), and the elevation token
`--shadow-sticky`. The `z-base`, `z-sticky`, `z-dev` and `shadow-sticky` utilities that the
design-token guard and the tokens guide recommended used to compile to nothing. `z-dev` matches the
value `@statebloom/devtools` falls back to, so its panels stack the same with or without these
tokens. `@statebloom/ui/merge` registers the new names, so a consumer `z-*` or `shadow-*` class
replaces them. A host that supplies its own `@theme` in place of `tokens.css` defines these four
tokens to use the utilities (#77).
