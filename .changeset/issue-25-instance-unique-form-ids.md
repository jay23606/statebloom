---
'@statebloom/view': minor
'@statebloom/ui': minor
---

**Breaking:** the ids that `FormAssociatedElement` and `DeclarativeFormElement` generate now include a
per-instance number, so two forms on one page no longer share ids (a second form's select and number
controls were left unlabeled and its `aria-describedby` pointed at the first form's error). The shared
summary id `form-validation-error` is now `form-validation-error-<n>`, read from the new protected
`validationSummaryId`; the `fieldErrorId` result for `DeclarativeFormElement` is now
`declarative-form-<n>-<field>-error`, and its select and number control ids are
`declarative-form-<n>-<field>`. Subclasses of `FormAssociatedElement` can use the new protected
`instanceSeq` in their own `fieldErrorId`. Migration: do not hard-code these ids in selectors or
`aria-describedby`; read them from the element (`fieldErrorId(field)`, `validationSummaryId`) or
query by `name`.
