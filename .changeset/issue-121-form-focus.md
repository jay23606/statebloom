---
'@statebloom/ui': patch
'@statebloom/view': patch
---

Form controls keep and accept focus. `sb-input` renders its plain and addon shapes from one
template, so adding or removing a `prefixAddon` or `suffixAddon` (a clear button that appears on the
first keystroke, say) keeps the same focused `<input>` and caret; the `<input>` is now always inside
a wrapper `<div>`, which has no classes without an addon. `fieldArray()` moves focus after Remove to
the next row's Remove button (Add when the list is empty) and after Add to the new row's first
control. `focus()` now works on `sb-slider` (first thumb), `sb-date-picker` (entry input or trigger)
and `sb-declarative-form` (first enabled control), and clicking a slider's or a picker-only date
picker's label focuses the same target. Enter in a date entry (single or range) that commits
successfully now submits the surrounding form instead of being swallowed. (#121)
