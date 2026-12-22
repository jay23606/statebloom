---
'@statebloom/view': patch
---

`skipLink()` scrolls to a target that cannot take focus. The link used to cancel the browser's
fragment navigation and then do nothing. Keep `tabindex="-1"` on the target: only then does focus
move with it (#295).
