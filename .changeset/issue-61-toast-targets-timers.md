---
'@statebloom/view': patch
'@statebloom/ui': patch
---

Toast buttons are easier to hit and a toast is harder to lose. The dismiss and action buttons now have
padding and a 24px minimum size, and a long message wraps inside the toast. A toast's timer stops while
the page is hidden and goes on with the time it had left, and a touch or pen press on a toast holds
it until 3 seconds after the lift. (#61)
