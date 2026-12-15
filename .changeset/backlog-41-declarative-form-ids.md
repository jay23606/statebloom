---
'@statebloom/ui': minor
---

**Breaking:** the id of a `DeclarativeFormElement` select or number control is now
`declarative-form-control-<n>-<field>` instead of `declarative-form-<n>-<field>`. A field named
`x-error` took the id that field `x`'s error slot uses, so two elements shared an id and
`aria-describedby` or `label[for]` could resolve to the wrong one. The error-slot id from
`fieldErrorId` is unchanged (`declarative-form-<n>-<field>-error`) and can no longer equal any
control id, and a field name with spaces or other special characters is still percent-encoded into
one token. Migration: do not hard-code the control id in a selector; query the control by
`name` or `data-testid`, or read the error-slot id from `fieldErrorId(field)`.
