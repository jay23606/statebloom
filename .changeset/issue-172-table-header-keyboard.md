---
'@statebloom/view': minor
---

**Breaking:** the sortable headers of `createTable` are no longer separate Tab stops. They were
`tabindex="0"` `role="button"` spans inside the grid, so a table with several sortable columns held
several Tab stops. The grid is now one Tab stop and the header row joins its keyboard model: Arrow
Up from the first row moves to the header row, Arrow Left/Right/Home/End move between sortable
headers, Enter or Space sorts the focused header, and Arrow Down returns to the cursor row.
`aria-activedescendant` names the focused header cell, which carries `data-active-cell`. A click on a
header still sorts it. Sortable header cells keep their own content and now carry `data-sortable` and
an `id`; the inner `role="button"` span and its `table-sort` class are gone.

Migration: style `[data-sortable]` (and `[aria-sort]`) instead of `.table-sort`, and reach a header
by keyboard through the grid instead of Tab. A table without sortable columns is unchanged.
