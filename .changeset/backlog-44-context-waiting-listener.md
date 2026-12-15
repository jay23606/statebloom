---
'@statebloom/view': patch
---

A `ContextConsumer` whose request no provider answered no longer adds a `context-provider` listener of its own to the document: the waiting consumers of one root share a single listener, added with the first and removed with the last. A part that legitimately never gets a provider, such as each standalone `sb-toggle`, now costs a set entry instead of a document listener, and a provider that connects later still answers every consumer waiting around it.
