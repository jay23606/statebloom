---
'@statebloom/testing': patch
---

`tabWalk`, `expectTabWalk`, `expectFocusContained` and `focusedStop` now give the same results in Firefox and WebKit as in Chromium. Each inspection waits two animation frames, so a stop the engine scrolls into view or restyles at its next rendering update is measured once it has settled; WebKit reveals a focused text field a frame after the key press, which `tabWalk` reported as outside the viewport. When focus falls to `<body>`, `tabWalk` clears the document selection before its next press, so Firefox, which starts that press from the caret a text field left behind, no longer reports a trap at the end of the page (#224).
