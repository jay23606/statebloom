---
'@statebloom/view': minor
'@statebloom/ui': patch
---

Menus (`<sb-menu>`, `<sb-context-menu>`, `<sb-menubar>`) now accept checkbox and radio items and
move on type-ahead. An item with `role="menuitemcheckbox"` or `role="menuitemradio"` keeps that role
and stays open when activated; keep its `aria-checked` current in your click handler. Typing a
character moves to the next item whose label starts with it, and typing it again cycles through the
matches (Ctrl, Meta and Alt chords are ignored). In a menubar, ArrowLeft and ArrowRight onto a
disabled top-level item or one with no menu now close the open menu and move focus to that item; the
old menu used to stay open behind the focus. The `@statebloom/ui` README describes the checkable
items (#120).
