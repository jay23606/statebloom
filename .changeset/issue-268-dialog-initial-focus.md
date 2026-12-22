---
'@statebloom/ui': patch
---

`initialFocus` on `dialog()`, `alertDialog()` and `drawer()` also accepts an `HTMLElement`, used as is; a string is still an element id. `DialogHandle` is now assignable to a host handle whose `update` takes `Partial<OverlayConfiguration>`.
