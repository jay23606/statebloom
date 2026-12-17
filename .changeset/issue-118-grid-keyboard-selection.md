---
'@statebloom/view': minor
---

`createVirtualList` and `createTable` grids can build a non-contiguous selection from the keyboard:
Ctrl/Cmd+Arrow Up/Down moves the cursor without changing the selection, and Space or Ctrl/Cmd+Space
then toggles the cursor row. Shift+Home, Shift+End, Shift+PageUp and Shift+PageDown extend the
selection like Shift+Arrow instead of clearing it, and Shift+Space selects from the anchor to the
cursor. In a list with editable columns, Arrow Left/Right move an active cell among those columns,
named by `aria-activedescendant` and marked with `data-active-cell`; F2 or Enter edits it.
`VirtualList.beginEdit(columnKey?)` takes the column to edit. Enter still fires `onActivate` while
the row itself has focus. (#118)
