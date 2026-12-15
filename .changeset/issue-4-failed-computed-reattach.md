---
'@statebloom/view': patch
---

A failing computed read through a computed that catches its error now stays live when its chain is disconnected, read with `peek()` and observed again. It still throws on its next read and the chain updates once a write makes it succeed, instead of serving a stale value and never updating again.
