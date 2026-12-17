---
'@statebloom/view': patch
'@statebloom/ui': patch
---

An open `<sb-popover>` and an open `<sb-date-picker>` calendar no longer close when a click inside them moves focus to an element that contains them, such as a `<main tabindex="-1">` or a `<dialog>`. Safari does not focus a clicked button, so it moves focus to that ancestor: before this fix, clicking a button in a popover, or the calendar's month buttons, closed the panel there and the click was lost. A click on the panel's text did the same in every browser. Escape now also closes either one while focus is on such an ancestor (#218).
