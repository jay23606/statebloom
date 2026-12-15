---
'@statebloom/view': patch
---

In development, a hot update of a `defineView` definition now reaches an element that was detached when the update ran. On reconnect it re-derives its `state()` under the new definition, carries over the state values whose keys still exist, and releases the old generation's controllers and disposers once, instead of rendering the new template over the old state (`TypeError: label is not a function`). An element whose swap threw retries `state()` on its next connect. Production builds are unchanged.
