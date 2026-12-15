---
'@statebloom/view': patch
---

In development, a hot update of a `defineView` definition no longer drops controllers that were attached outside `state()`: controllers attached with `addController()` before connect or after it, and the dev instrumentation controller behind `installDefineViewProfiler()` and `<sb-inspector>`. Before, they were released and never acquired again, so a swapped element vanished from the inspector, stopped recording in the render HUD, and an application controller stopped getting `hostConnected` and `hostUpdate`. They now see one `hostDisconnected` and one `hostConnected` per update. After an update they run before the controllers that the new `state()` attaches, in their original order. Controllers that the old `state()` attached are still replaced by the new ones. Production builds are unchanged.
