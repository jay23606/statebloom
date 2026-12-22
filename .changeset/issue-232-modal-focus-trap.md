---
'@statebloom/view': patch
'@statebloom/ui': patch
---

A modal `OverlayElement` (`dialog()`, `drawer()`) and an open `<sb-date-picker>` calendar now move focus themselves on every Tab and Shift+Tab, Option+Tab included, instead of only at the first and last stop. Safari with the system's keyboard navigation off skips buttons and links on Tab, so one Tab could leave the modal there. Ctrl+Tab and Cmd+Tab stay with the browser (#232).
