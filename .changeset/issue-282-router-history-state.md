---
'@statebloom/router': minor
---

**Breaking:** `createMemoryNavigator` and `createHistoryNavigator` keep a structured clone of the `state` passed to `navigate()`, so `getLocation().state` is no longer the passed object, and `createMemoryNavigator` throws a `DataCloneError` for a value that cannot be cloned, as the History API does (#283). Migration: pass plain data as `state`, and call `navigate()` again to change it.

`bindUrlCodec(...).canonicalize()` and `update(patch, { replace: true })` keep the history entry's `state` instead of resetting it to `null` (#282). A push still starts with `null`.
