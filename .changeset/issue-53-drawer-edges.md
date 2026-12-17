---
'@statebloom/view': patch
'@statebloom/ui': patch
---

`drawer()` panels rest on their edge. An `inline-end` drawer sits at the inline end (the right in a
left-to-right page, the left in a right-to-left one) instead of the start or the centre, an
`inline-start` drawer at the inline start, and both are full height; a `block-end` drawer sits at
the bottom, spans the viewport width and keeps its height cap. `OverlayElement`'s edge placements
reset the modal dialog's UA `margin: auto` and the inset opposite their edge, and the regenerated
`@statebloom/ui/styles.css` carries the new utilities (#53).
