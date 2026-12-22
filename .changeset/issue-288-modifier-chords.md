---
'@statebloom/view': patch
'@statebloom/ui': patch
---

The arrow-key widgets no longer cancel Alt, Ctrl and Cmd chords, so Alt+Left and Cmd+Left go back in
the browser's history while one has focus. This covers the accordion, radio group, toggle group,
resizable, menus, menubar, select, combobox, command palette and `RovingTabindexController` in
`@statebloom/view`, and the tabs, slider and date picker calendar in `@statebloom/ui`. The documented
chords stay: Alt+Arrow on a select or combobox (Alt+Arrow Up now selects the combobox's
highlighted option and closes its list), Alt+Arrow Down on a date field and Ctrl+Page Up/Down in the
calendar. Shift is unaffected (#288).
