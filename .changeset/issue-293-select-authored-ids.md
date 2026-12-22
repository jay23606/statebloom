---
'@statebloom/view': patch
---

An `id` you set on `<sb-select-trigger>`, `<sb-select-content>` or `<sb-select-item>` is kept, so
labels, error-summary links and tests that target it work. `aria-controls` and
`aria-activedescendant` point at your ids; a part without one still gets a generated id. In
`SelectContext`, `triggerId`, `contentId` and `optionId()` return the id in use (#293).
