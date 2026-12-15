---
'@statebloom/view': patch
---

`ResizableElement` now keeps a `value` assigned through the property before the element first
connects. Before, the first connect replaced it with the `value` attribute or `50`, so a split pane
bound with Lit `.value=${width}` started at the wrong size. The property wins over the attribute, is
clamped to the final `min`/`max`, and a later `value` attribute write still applies. Assigning
`value` while the element is not connected no longer emits `change`.
