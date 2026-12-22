---
'@statebloom/view': patch
---

Using an item of an `sb-menu` placed inside an `sb-menubar` dropdown no longer closes the menubar or
moves focus to its top item. The same holds for a menu nested inside an `sb-menu` popup. In all three
menus, pressing a separator, a label or padding in a popup keeps focus on the current item, so the
keys still work (#377).
