---
'@statebloom/ui': patch
---

`switch` and `progress` are visible when they should be. The OFF switch track is now filled and
bordered with the control border colour, 3.2:1 to 9.7:1 against the page in the light, dark,
high-contrast and dark-high-contrast themes (it was about 1.1:1). Under forced colors the ON switch
is `Highlight` with a `HighlightText` thumb, the OFF switch is `Canvas` with a `CanvasText` border and
thumb, and the `progress` fill is `Highlight` on an outlined track, so state no longer disappears. (#59)
