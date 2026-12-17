---
'@statebloom/local-first': patch
---

The write-path coordinator now deletes `superseded` and `abandoned` intents by itself, from memory and from the `intents` table, at the end of every `flush` and `applySyncBatch`. Before, they were collected only when the application called `gc()`, which nothing in the package did, so every write replaced while offline or behind a write in flight stayed in the log for good and every later emit and flush scanned it. `bootCoordinator` deletes those rows before it reads the log and runs `gc()` once, which also collects a `confirmed` intent the seed `base` already holds. `loadIntents` no longer returns `superseded` or `abandoned` rows, and `discardStaleSchema` no longer returns them on `preservedIntents` or counts them in `intentCount`: they are dropped with the table. A queued or in-flight write, one that was sent and not answered, and a listed conflict or reject are never collected. `gc()` still works and no longer needs to be called (#89).
