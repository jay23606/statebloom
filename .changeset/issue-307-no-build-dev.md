---
'create-statebloom': patch
---

The scaffold's `no-build.html` loads `@statebloom/view` from esm.sh with `?dev`, the development build, so StateBloom's diagnostics run on that page. A comment says to remove `?dev` for production (#307).
