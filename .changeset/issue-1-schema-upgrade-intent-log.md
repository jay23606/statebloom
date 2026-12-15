---
'@statebloom/local-first': minor
---

A schema-upgrade boot no longer loses unsent writes. With `schema`, `bootCoordinator` now
discards the stale schema, loads the new one, writes the preserved intents back and stamps the new
version in one transaction. A boot that is interrupted or fails in that window leaves the previous
schema and its intent log, and the next boot retries the upgrade. A preserved intent keeps its
workspace and its `conflict_snapshot`, so a surfaced conflict stays a conflict instead of coming
back as a plain reject. `discardStaleSchema`, `loadSchemaBoot`, `stampSchema` and
`readSchemaVersion` also accept a `PgliteTransaction`.

**Breaking:** `PgliteTransaction` requires `exec(sql)`. Migration: a `PgliteEngine` implemented by
hand passes an `exec` on the transaction object its `transaction` hands to the callback, running
the SQL inside that transaction (PGlite's `tx.exec`).
