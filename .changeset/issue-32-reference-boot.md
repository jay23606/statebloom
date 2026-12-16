---
'@statebloom/local-first': patch
---

The README's "Bring your own entity" section now names the boot to copy from the reference consumer: `bootCoordinator` with the app's `schema`, `userId` and submit port, which loads the intent log, queues a write that was in flight again and sends the queued writes after a reload. A coordinator built with `createWritePathCoordinator` over an empty log shows those writes through the SQL overlay but never sends them (#32).
