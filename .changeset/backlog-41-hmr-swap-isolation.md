---
'@statebloom/view': patch
---

In development, a hot update of a `defineView` definition no longer stops at the first live element whose teardown throws: every other live element still switches to the new definition, and `applyDefineViewHotUpdate` returns a `reload` result whose reason carries each error message. The element that threw stays torn down, showing its last render, until the next hot update or its next connect re-derives it under the new definition.
