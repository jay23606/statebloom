---
'@statebloom/view': patch
---

A view inserted by another view's template now connects and disconnects untracked. Its `state()` and its controllers' `hostConnected`/`hostDisconnected` may write a signal the parent template read without throwing `ReactiveCycleError`, and a child's `state()` reads no longer subscribe the parent.
