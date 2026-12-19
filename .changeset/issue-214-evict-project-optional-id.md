---
'@statebloom/local-first': patch
---

`evictProject` no longer fails on a project-scoped table with no id column, such as a `(task_id, user_id)` follower table. The entity key is now opt-in: a `direct` or `via-pivot` entry contributes entities (and unsynced-create conditions) only when it names an `idColumn`, instead of defaulting to `'id'`. Entries without one are still deleted. Hosts whose `direct` or `via-pivot` tables are entities the intent log holds writes for must now set `idColumn` on them.
