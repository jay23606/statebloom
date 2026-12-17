---
'@statebloom/ui': patch
---

`slider` can be dragged by touch. The track sets `touch-action: pan-y`, so a finger drag along the track
no longer ends in a `pointercancel` when the browser takes it as a page pan, while a vertical swipe that
starts on the slider still scrolls the page. The pointer target is now at least 24 CSS px: each thumb is
24px square instead of 16px, and a transparent band makes the 8px track 24px high. Mark labels sit 4px
lower to clear the larger thumb. (#54)
