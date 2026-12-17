---
'@statebloom/view': patch
---

`createLazyComponent` now writes `data` and `loading` (and `error` and `loading`) in one batch, so an effect or view that reads both runs once per load and never sees the new value while `loading` is still true. Before, a load rendered twice. Multi-select in `<sb-select>` now writes the selected values and the highlighted option in one batch, so the option effects run once per pick instead of twice.
