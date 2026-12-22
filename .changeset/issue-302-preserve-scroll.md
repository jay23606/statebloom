---
'@statebloom/router': minor
---

`RouterNavigator.navigate()` accepts `scroll: 'preserve'`, which changes the URL without moving the viewport, and the new `NavigateOptions` type describes its options. `bindUrlCodec(...).update()` accepts `scroll` too (#302).

**Breaking:** `bindUrlCodec(...).update(patch, { replace: true })` keeps the scroll position instead of going to the top, and so does `canonicalize()`. Migration: pass `scroll: 'auto'` where the page should still go to the top.
