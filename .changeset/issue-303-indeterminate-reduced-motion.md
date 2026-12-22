---
'@statebloom/ui': patch
---

Under `prefers-reduced-motion: reduce`, an indeterminate `progress()` bar draws diagonal stripes over
the whole track. It was a static two-fifths bar that read as 40% complete (#303).
