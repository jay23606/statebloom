---
'@statebloom/view': patch
---

`RadioGroup` and `ToggleGroup` now always keep one Tab stop. When the `value` matches no registered item, or the selected or pressed item is removed, the first enabled item becomes the Tab stop instead of leaving none.
