---
'@statebloom/view': minor
---

A `<sb-select multiple>` with many options selected no longer drops frames on each arrow key and
pick. A highlight move does not rebuild the trigger label, and a pick costs options plus selected
values instead of their product. `SelectContext` gains `selectedSet`, the selected values as a
`ReadonlySet` signal, for parts that test membership (#316).
