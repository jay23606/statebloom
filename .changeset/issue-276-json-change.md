---
'@statebloom/local-first': minor
---

**Breaking:** `coordinator.emit` (and so `StoreHandle.emit`) rejects a `change` JSON cannot round-trip, such as one holding `NaN`, `Infinity`, a `Date`, `Map`, `Set` or class instance, instead of showing one value before a reload and another after (#276). Keys holding `undefined` are dropped and `-0` becomes `0`, in memory as on disk. Migration: convert such values before emitting, for example a `Date` with `toISOString()`.
