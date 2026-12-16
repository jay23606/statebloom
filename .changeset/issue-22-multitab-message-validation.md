---
'@statebloom/local-first': patch
---

The multi-tab runtime now parses every message it receives on its `BroadcastChannel` against the store protocol and drops one that does not match, with a `[multitab]` console warning. Before, it handed any message to the leader or follower tab: a `req` without a `clientId` or an `evict` with a wrong-typed field reached the store core, and a non-object message threw inside the channel's message handler. `StoreRequest`, `StoreEvent`, `WireNewIntent`, `EvictReason` and `TraceCarrier` are now inferred from the Zod schemas the runtime parses with; their shapes are unchanged. The channel still trusts every script on the same origin that knows the data directory name: the check stops malformed messages, not a hostile script that posts well-formed ones (#22).
