---
'@statebloom/view': patch
---

A `defineView` prop whose default is a single literal is typed as that literal's primitive, so
`props: { active: false }` types `el.active` (and the `active` accessor `state()` and `template()`
read) as `boolean`, and `el.active = true` type-checks. It was typed as the literal `false`. The same
applies to `{ default: true }` and to single string or number literals, including a lone default
written `'x' as const`, which is also typed `string`. A default typed as a union of literals, such
as `'sm' as 'sm' | 'lg'`, keeps that union, so declare a union to keep a fixed value set. A branded
primitive (`string & { __b: 1 }`) or a template-literal type (`` `a-${number}` ``) is not a literal
and keeps its declared type (#199, #243).
