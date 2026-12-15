---
'@statebloom/ui': patch
---

Fix `<sb-checkbox>` and `<sb-switch>` toggling on every auto-repeated `keydown`. Holding Space (or Enter on the switch) now toggles once, and a held Enter on the checkbox submits its form once.
