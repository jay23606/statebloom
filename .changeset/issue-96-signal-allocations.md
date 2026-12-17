---
'@statebloom/view': patch
---

A `signal()` or `computed()` no reaction reads no longer allocates an observer set, and a write no
longer copies the set of its observers (nor a computed forwarding the write to its own). A flush wave
no longer copies the queue of effects it runs. Creating a signal takes about 30% less heap; `set` and
`peek` still work when called off the signal. (#96)
