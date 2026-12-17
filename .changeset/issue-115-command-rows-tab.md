---
'@statebloom/view': patch
---

The command palette's result buttons are no longer Tab stops. Each carries `tabindex="-1"`, so Tab moves from the query input to the next field instead of walking every result, and the arrow keys keep working because focus never leaves the input. The rows stay clickable.
