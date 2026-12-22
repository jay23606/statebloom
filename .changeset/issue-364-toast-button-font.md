---
'@statebloom/view': patch
---

The action and dismiss buttons of `<sb-toaster>` now take the toast's font. Without a CSS reset they
rendered in the browser's button face (Arial 13.33px); they now inherit the toast's font family and use
its text size. Both stay at least 24 CSS px high. (#364)
