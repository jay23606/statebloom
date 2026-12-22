---
'@statebloom/view': patch
---

`sb-menubar` now wires and arrows through `[data-menu-item]` elements wrapped in a
`role="group"`, or any other element, inside `[data-menu-content]`. An owner item with an open
popup no longer has its accessible name doubled: while open it carries `aria-label`, unless you
gave it `aria-label` or `aria-labelledby` (#362).
