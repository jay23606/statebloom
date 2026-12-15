---
'@statebloom/view': minor
---

`createVirtualList` (and so `createTable`) follows its container's size. Without an explicit
`viewportHeight`, a container that grows or shrinks re-renders the rows the new viewport shows and
fires `onWindowChange` with the new window, with no scroll event needed. Where `ResizeObserver` is
missing, the list re-slices on the next scroll as before.

**Breaking:** a list whose container has height 0 (hidden or not yet laid out) no longer renders
every row it holds. It renders a fallback window of 20 rows plus `overscan` each side, and the real
viewport slice once the container gains a height. Migration: code that read rows beyond that window
from the DOM of a hidden list passes `viewportHeight` with the height to render for, or reads the
rows from its own data instead.
