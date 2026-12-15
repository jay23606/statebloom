---
'@statebloom/view': patch
---

`RadioGroup` and `ToggleGroup` now handle keys only when they come from one of their own items. A text input, textarea, select, contenteditable region or button nested in the group keeps its own keys, so typing a space or moving the caret in an "Other" field no longer gets cancelled or changes the selection. Keys from an element inside an item, such as an icon, still act on that item.
