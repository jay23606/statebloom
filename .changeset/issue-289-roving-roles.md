---
'@statebloom/view': minor
'create-statebloom': patch
---

`RovingTabindexController` takes `role`, `itemRole`, `selectionAttribute` and `orientation` options, so
it can drive a toolbar or a list as well as a listbox. `role: 'toolbar'` moves on Left and Right
(swapped in right-to-left) and leaves the buttons' semantics alone; `role: null` keeps the roles of
native list markup. Without these options it builds the same vertical listbox as before. The
StateBloom skill says when to set `role`
([#289](https://github.com/statebloom/statebloom/issues/289)).
