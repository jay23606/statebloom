---
'@statebloom/view': patch
---

The overlay's height cap is now a single `dvh` value. It used to be written as a `vh` value and then
a `dvh` value, but both contain `env()`, so the `vh` write never acted as a fallback and was removed.
The cap is also no longer rewritten on every render when it has not changed.
