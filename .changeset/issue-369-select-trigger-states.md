---
'@statebloom/view': minor
'@statebloom/ui': patch
---

`<sb-select-trigger>` has two new custom states: `:state(disabled)` while the select is disabled (its
own `disabled` attribute or a `<fieldset disabled>`), and `:state(placeholder)` while no selected
value resolves to a label. `selectTriggerClass()` styles both, and `variants.css` adds the
`state-placeholder` variant (#369).
