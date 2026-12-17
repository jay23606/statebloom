---
'@statebloom/view': patch
---

With `rowId` set, a `patch` delta that keeps every changed row's id at its rank (a field edit) no
longer rebuilds row-id maps over the whole `createVirtualList` window for the re-rank check, the
cursor and editor remap, and, when the result size is unchanged, the selection tracking. The check
reads only the patch's changes. In a 50,000-row in-memory window, a one-row field edit went from
about 15 ms to under 0.1 ms per `apply()` in a happy-dom micro-benchmark. (#93)
