---
'@statebloom/view': patch
---

`skipLink()` works on a target without a `tabindex`: it scrolls to the target and focuses it, with
`tabindex="-1"` until it loses focus. The link used to do nothing (#295).
