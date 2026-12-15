---
'@statebloom/view': patch
---

A property assigned to a compound element before its tag is defined now takes effect when the
element upgrades. This covers `RadioGroupElement.value`, `ToggleGroupElement.value` and `values`,
`ToggleElement.pressed`, `AccordionElement.value` and `values`, and `ResizableElement.value`. Before,
the early assignment left an own property on the element that hid the real setter, so the value was
ignored and every later assignment was lost too. This affected lazy registration and frameworks that
set properties on a tag that is not yet defined, such as Lit `.value=`. The early value wins over
the `value` attribute and emits no `change`. A grouped `ToggleElement` still follows its group.
