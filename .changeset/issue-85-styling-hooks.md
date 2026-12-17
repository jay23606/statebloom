---
'@statebloom/view': patch
'@statebloom/ui': patch
---

The `@statebloom/ui` README has a styling-hooks table with one row per element: its `:state()` names, `data-*` names, the custom properties its module reads and its `size` values. The `@statebloom/view` README has the same for the built-in elements, with their events. Both tables are generated from the element sources, so they cannot drift from the code, and `custom-elements.json` carries the same `cssStates` and `cssProperties`. The ui README also states that the default tags, `:state()` names and `data-*` names in the tables are public, and that a rename is listed as breaking. No hook was renamed.
