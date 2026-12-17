---
'@statebloom/local-first': minor
---

**Breaking:** a `teardown` eviction no longer deletes unsent writes. `WritePathCoordinator.evictWorkspace` takes the eviction's `EvictReason` as a required second argument. With `'teardown'` (a workspace switch, an app dispose, and the default of `StoreHandle.evict`) the coordinator stops serving the workspace in memory and keeps every durable `intents` row, so the next boot of the workspace sends the writes it had not sent; whether the synced tables are deleted stays the store core's choice. With `'revoked'` it deletes the workspace's intents, unsent writes included, as before, and the delete now runs after any emit whose write was still being stored. `wipe()` still deletes everything. Before, every eviction deleted the intent log, so leaving a workspace offline as its last tab lost the edits made there (#33).

Migration: in a store core, pass the `evict` request's reason on: `coordinator.evictWorkspace(req.scope.workspaceId, req.reason ?? 'teardown')`, and delete the synced rows (`evictWorkspace` from `@statebloom/local-first/internal`) for `'revoked'`; on `'teardown'` keep them or delete them as before.
