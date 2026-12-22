---
'@statebloom/view': minor
'@statebloom/ui': patch
---

Menus have an accessible name and popover content has a role. `<sb-menu>` names its
menu after the trigger, which gets an `id` if it has none, `<sb-context-menu>` uses the `aria-label`
or `aria-labelledby` of its trigger area (without one, name the content yourself), and `<sb-menubar>` names each
menu after the label of the item that owns it. `<sb-popover>` content without a `role` becomes a
`dialog`, and a dialog without a name is named after the trigger. An `aria-label`, `aria-labelledby`, `title`
or `role` you set on the content is kept. The popover trigger's `aria-haspopup` now follows the
content's role instead of always being `dialog`, and is absent for a role that is not a popup role.
Menu type-ahead also works on items whose label is a template expression, and ignores `aria-hidden`
children. The `@statebloom/ui` README describes the popover defaults (#290).
