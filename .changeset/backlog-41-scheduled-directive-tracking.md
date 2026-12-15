---
'@statebloom/view': patch
---

A `defineView` element given a `schedule` that defers the commit now re-renders when a signal changes that lit-html read while committing: a `guard` or `repeat` callback, a `map` callback, a custom directive's `render`, a `ref` callback. Before, such a signal was a dependency only when the commit ran synchronously.
