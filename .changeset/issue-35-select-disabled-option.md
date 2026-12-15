---
'@statebloom/view': patch
---

Fix `sb-select` so a selected-but-disabled option can no longer be toggled off from the keyboard. Enter, Space and type-ahead now ignore disabled options, and opening the listbox highlights the first enabled selected option (or the first enabled option) instead of a disabled value. Programmatic `value` and `values` writes are unchanged.
