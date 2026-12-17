---
'@statebloom/view': patch
---

The page scroll lock of `OverlayElement` (`sb-overlay`), and so of `dialog()` and `drawer()`, keeps
the page from shifting sideways when an overlay opens or closes on a platform with classic
scrollbars: while the lock is held and the page shows a scrollbar, the root element gets
`scrollbar-gutter: stable`, and the author's inline value comes back when the last overlay closes
(#63).
