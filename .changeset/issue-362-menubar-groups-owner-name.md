---
'@statebloom/view': minor
---

**Breaking:** in `sb-menubar`, an item (`data-menubar-item`, or a `data-menu-item` that owns a
submenu) owns the `data-menu-content` element that immediately follows it. A popup inside its item is
no longer found. An owner can now be a `<button>`, and its accessible name no longer repeats while its
popup is open. The two may be wrapped in one element for layout, which gets `role="none"` unless it
has a role. Items wrapped in a `role="group"`, or any other element, are now wired and reached with
the arrow keys.
Migration: move each `data-menu-content` out of its item to directly after it (#362, #377).
