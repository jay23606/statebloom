---
'@statebloom/view': patch
---

`updateComplete` now settles `false` when `template()` or a controller's `hostUpdate` throws on a re-render, instead of staying pending. The error still propagates to the caller as before.
