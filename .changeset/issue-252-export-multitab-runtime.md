---
'@statebloom/local-first': minor
---

`createMultiTabRuntime` is exported from `@statebloom/local-first/internal`, with the types `MultiTabRuntime`, `MultiTabRuntimeOptions`, `ChannelLike` and `LockManagerLike`, so an application's store worker can let several tabs share one store core (#252). The README, "Several tabs on one data directory", has the worker. `WorkerLike` now accepts a platform `Worker` as it is, without a cast.

A leader change no longer reorders, repeats or drops requests (#253). A request runs on one leader, in the order the tab made it; a closing leader takes nothing more; and `flush`, a `'revoked'` `evict`, `evictProject`, `resolveConflict`, `acknowledgeReject`, `retryUnanswered`, `discardUnanswered` and `inspect` reach the next leader, as `emit` and `wipe` did. A `'teardown'` eviction made while no leader is listening is dropped, which keeps the data. A request that arrives after its tab closed no longer attaches the tab again, so later teardown evictions are not skipped on its account.

`destroy()` on the leader tab resolves once its store core has closed, instead of waiting out its 8 s timeout, and a waiting tab then leads (#254).
