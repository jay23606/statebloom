---
'@statebloom/view': patch
---

ArrowDown, ArrowUp, Enter and Space on the trigger of an `sb-menu` placed in a menu popup now only
open that menu. The surrounding menu no longer also moves its highlight or activates its highlighted
item. A menu popup now ignores any key press that a control inside it has already handled with
`preventDefault()` (#381).
