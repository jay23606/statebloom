---
'@statebloom/ui': patch
---

Fix `drawer()` leaving a `transform` on its `<dialog>` after the slide-in and slide-out. A transformed
element is the containing block of its `position: fixed` descendants, so fixed content inside an open
drawer was positioned against the drawer instead of the viewport. The drawer now removes the
transform a frame after each slide ends.
