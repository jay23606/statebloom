---
'@statebloom/view': patch
---

Fix `AccordionElement` keyboard navigation from inside a trigger: ArrowUp, ArrowDown, Home and End now work when the event target is an icon or wrapped label inside a trigger, and keys from an editable control nested in a trigger are left alone.
