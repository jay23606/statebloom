---
'@statebloom/view': minor
---

**Breaking:** `sb-select` and `sb-radio-group` submit a value with a form only while a registered,
enabled `sb-select-item` or `sb-radio` carries it, as a native `<select>` and radio group do; their
`formValue` reports the same. `value` and `values` keep what was written. `SelectContext` requires
`itemDisabledChanged()`. Migration: to submit a value, give it an enabled item; an implementation of
`SelectContext` adds `itemDisabledChanged()` (#357).
