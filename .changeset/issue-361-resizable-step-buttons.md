---
'@statebloom/view': patch
---

`sb-resizable` generates its step buttons with decrease before increase, also when you author only
one of them, and sets `aria-disabled="true"` on the decrease button at `min` and on the increase
button at `max` (#361).
