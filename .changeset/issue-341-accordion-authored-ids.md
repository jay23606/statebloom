---
'@statebloom/view': patch
---

An `id` you set on `<sb-accordion-trigger>` or `<sb-accordion-panel>` is kept, and `aria-controls` and
`aria-labelledby` point at it; a part without one still gets a generated id. `triggerId` and `panelId`
of `<sb-accordion-item>` return the id in use (#341).
