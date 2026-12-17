---
'@statebloom/view': patch
---

`PopoverElement` (`sb-popover`) closes when focus moves from its trigger or its content to anything
outside both, so Tab past the panel's last control no longer leaves it open over the page. Escape
also closes it while nothing has focus (after a click on the panel's text, or in a browser that does
not focus a clicked button) and returns focus to the trigger (#113).
