---
'@statebloom/view': patch
---

`RadioGroup` and `ToggleGroup` leave an editable control nested inside one of their items to that
control: keys and clicks on an `input`, `textarea`, `select`, `contenteditable` region or
form-associated custom element inside a radio or toggle no longer select or toggle the item, are not
cancelled, and do not move focus off the control, so an "Other" text field inside a radio can be
clicked into and typed in. A standalone `sb-toggle` follows the same rule. Keys and clicks on the
rest of an item, such as its icon or label, still act on the item, and a control placed in the
group outside the items keeps its own keys as before.
