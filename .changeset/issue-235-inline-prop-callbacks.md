---
'@statebloom/view': minor
---

An inline `validate`, `parse` or `stringify` in a `defineView` prop now takes its parameter type from
the same entry's `default` (`{ default: 5, validate: (v) => v > 0 }` types `v` as `number`), instead of
an implicit `any` that failed under `strict` (#235). `defineView` gains a trailing, defaulted generic
parameter for this; the existing parameters and their order are unchanged. New type exports:
`InlinePropContext` and `ViewPropsOf`.
