---
'@statebloom/local-first': patch
---

The multi-tab leader no longer stops serving every tab after the store core's `handle` rejects a request. Before, one rejection (an `emit` whose write could not be persisted, for example) made the leader skip every later request from every tab without a signal, and `destroy()` never reached the core, so its engine stayed open. Now the tab that sent the rejected request receives an `error`, seen through `onWorkerError`, with fixed text and `context.failure` `'request'`, `context.request` the request's kind and, for an `emit`, `context.intentId`; a sync's `applyChanges` rejects; and the next request runs. A follower tab no longer replays a rejected emit to a later leader: that write was not accepted, as in a single tab. A rejected `wipe` is reported with `context.failure` `'wipe'`, the engine is then closed, and the other tabs close as for a wipe that succeeded. `StoreCore.handle` documents this (#29).
