---
'@statebloom/view': minor
---

Touch and mouse users can reach context menus and cell editing. A click on a `<sb-context-menu>`
trigger opens the menu (a second press closes it), and a touch or pen contact held for 500 ms without
moving opens it at the contact point, for devices with no right-click. In `createVirtualList` and
`createTable`, a double-click on an editable cell opens its editor, and a touch tap on an editable
cell makes it the active cell while a second tap edits it. Ctrl/Cmd + click with nothing explicitly
selected now keeps the cursor row selected next to the clicked row, as Ctrl/Cmd + Arrow does. (#62)
