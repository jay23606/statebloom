---
'@statebloom/view': minor
---

**Breaking:** the keyboard now highlights disabled `sb-select-item` options instead of skipping them,
as in `sb-command` and the menus: arrow, Page Up/Down, Home and End keys and type-ahead in an open
`sb-select` land on them, and opening highlights the first selected option even if it is disabled.
They still cannot be selected; Tab and Alt+ArrowUp close the list without selecting one. Migration:
a test or script that counts key presses counts disabled options too (#365).
