---
'@statebloom/view': patch
---

Fix an accordion whose item tag is defined after its trigger and panel tags: the trigger and panel that had already joined their Root now take the item's `id`, `aria-controls` and `aria-labelledby`, its `value` and `disabled` state, once the item upgrades, so definition order no longer matters. `AccordionElement` keyboard navigation now also leaves keys from a form-associated custom element nested in a trigger alone, as it does for an `input`, `textarea` or `contenteditable` region.
