---
'@statebloom/ui': minor
---

**Breaking:** pressing Enter on a focused `<sb-checkbox>` (including `checkboxGroup` items and its
select-all box) no longer toggles it in real browsers, and now submits the associated form, as a
native checkbox does. Migration: code that relied on Enter toggling a checkbox should use Space, or
use `<sb-switch>`, where Enter still toggles.
