---
'@statebloom/ui': minor
---

`tokens.css`, `tokens.json` and the prebuilt `styles.css` now define the layer tiers `--z-index-raised` (10), `--z-index-overlay` (50) and `--z-index-toast` (100) and the elevation token `--shadow-toast`. The `z-raised`, `z-overlay`, `z-toast` and `shadow-toast` utilities the primitives already used compiled to nothing before: the date-picker, select and combobox popups and the toast stack had `z-index: auto`, and toasts had no shadow. `@statebloom/ui/merge` registers the new names, so a consumer `z-*` or `shadow-*` class replaces them. A host that supplies its own `@theme` in place of `tokens.css` defines these four tokens to get the same result.
