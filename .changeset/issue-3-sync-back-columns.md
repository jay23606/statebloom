---
'@statebloom/local-first': minor
---

`createSyncBackSink` and each `SyncBackSinkEntry` accept `idColumn` and `revisionColumn` (defaults
`'id'` and `'revision'`), so a table whose `EntityOverlayDescriptor` uses other column names (for
example `note_id` and `version`) now hands confirmed intents back and lets them be released. An
upsert for the overlaid table that lacks a string id or numeric revision in those columns is no
longer skipped silently: the sink logs a `console.warn` once per batch.
