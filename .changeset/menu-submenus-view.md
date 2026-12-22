---
'@statebloom/view': minor
---

`sb-menu` and `sb-context-menu` support submenus, as `sb-menubar` does: an item whose direct child is
a `[data-menu-content]` (`[data-context-menu-content]` in a context menu) owns one, to any depth. An
owner is not a `<button>`. In both elements, an item's level is now the nearest popup around it, so
the items of another popup nested inside are no longer part of the menu. (#368)
