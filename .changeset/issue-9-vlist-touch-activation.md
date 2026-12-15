---
'@statebloom/view': minor
---

Scrolling a virtual list by touch no longer selects and opens the row the finger started on.

**Breaking:** a touch or pen tap on a `createVirtualList` or `createTable` row now selects it and
fires `onActivate` (and `onSelect`) on `pointerup` instead of `pointerdown`, and only when the
contact moved at most 10 CSS px, the list did not scroll and no `pointercancel` arrived. A
non-primary touch does not tap and cancels a pending one. Mouse presses and pointer events with no
`pointerType` still select and activate on `pointerdown`. Migration: code that dispatches a touch
or pen `pointerdown` to open a row also dispatches the matching `pointerup` with the same
`pointerId`.
