---
'@statebloom/view': patch
---

A `ContextProvider` now listens for `context-request` as soon as it is constructed, not only once its host connects. A `defineView` provider builds it in `state()`, before the first render, so a consumer the provider's own template renders is answered when it connects instead of getting `undefined` until a later microtask or never (#198).
