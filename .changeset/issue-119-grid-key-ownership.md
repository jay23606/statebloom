---
'@statebloom/view': patch
---

The `createVirtualList` and `createTable` grid no longer takes keys it does not own: a key from a
focused element inside a row (including custom-element controls with a `role` or `tabindex`, such as
`sb-toggle`), a key already `preventDefault()`ed, Alt chords, and Ctrl/Cmd chords other than
Ctrl/Cmd+A, Ctrl/Cmd+Space and Ctrl/Cmd+Arrow Up/Down. Tab or a click away from the open inline
editor commits the edit and leaves focus on the new element instead of pulling it back to the grid.
Focus entering the grid names and announces the cursor row, and the editor `<select>` is labelled
with its column's `header` (else `key`). (#119)
