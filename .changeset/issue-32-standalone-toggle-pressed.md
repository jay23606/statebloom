---
'@statebloom/view': patch
---

A standalone `sb-toggle` no longer resets its pressed state to the `pressed` attribute every time it
connects. The attribute now seeds the state only on the first connect, and not at all when `pressed`
was assigned through the property first, so `.pressed = true` before insertion is honoured and a
re-inserted or reparented toggle keeps the state the user reached. A toggle that leaves a toggle
group and becomes standalone seeds from the attribute again.
