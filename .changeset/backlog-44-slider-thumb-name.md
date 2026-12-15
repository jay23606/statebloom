---
'@statebloom/ui': patch
---

`sb-slider` mirrors the name it actually submits onto each thumb as `data-name`: a non-empty `name`
attribute on the host now wins over `configuration.name` there, as it does for the form value, and a
later change to the host `name` updates the thumbs.
