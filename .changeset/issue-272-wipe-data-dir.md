---
'@statebloom/local-first': minor
---

**Breaking:** `StoreHandle.wipe()` now also removes the store's `dataDir` from browser storage, so the bytes of signed-out content no longer stay in PGlite's files (#272). It covers `idb://`, `opfs-ahp://` and `memfs2opfs://`, needs no code in the application or its store core, and rejects when the directory could not be removed, for example because a tab outside `createMultiTabRuntime` has it open. With several tabs, the leader removes it before another tab can lead, and a wipe that failed rejects in every tab that asked for one. Migration: the store core must close its engine on a `wipe` request, as documented; call the new `removeDataDir(dataDir)` to try again after a rejection. With a `dataDir` outside browser storage (a file system path), `wipe()` deletes the tables and then rejects: remove the directory in the application.

`removeDataDir` is exported for that, and for a host that calls `wipeStore` on its own engine: call it after closing the engine.

Project and workspace revocation still delete logically. The README, "What stays on disk", says what remains after each.

While a tab on an older version still leads, a newer tab's `wipe()` rejects: that leader does not remove the directory.
