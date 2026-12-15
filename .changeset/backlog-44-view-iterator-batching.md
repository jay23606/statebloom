---
'@statebloom/view': patch
---

`render()` now batches the `@event=` handlers in templates that the generators of lit-html's own `map` and `join` (with a function joiner) yield. Before, those generators were consumed during the commit, after the walk that wraps handlers, so a handler that wrote two signals re-ran its effects twice. A re-iterable collection such as a `Set` of templates is still not walked.
