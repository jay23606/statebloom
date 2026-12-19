---
'@statebloom/view': patch
---

A `defineView` prop whose default is a single literal is typed as that literal's primitive, so
`props: { active: false }` types `el.active` (and the `active` accessor `state()` and `template()`
read) as `boolean`, and `el.active = true` type-checks. It was typed as the literal `false`. The same
applies to `{ default: true }` and to single string or number literals. A default typed as a union of
literals, such as `'sm' as 'sm' | 'lg'`, keeps that union (#199).
