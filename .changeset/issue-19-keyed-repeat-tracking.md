---
'@statebloom/view': patch
---

`keyedRepeat` now evaluates item templates while `template()` runs, so signals read inside a row stay reactive when `defineView` is given a non-default `schedule`.
