---
'@statebloom/ui': minor
---

A `DeclarativeField` of any `kind` takes `required: true`. The label shows the ` *` marker the other form
controls use, and assistive tech hears that the field is required before a submit. A `checkboxes` group
carries it in its name, which ends with the new `requiredLabel` (default `'required'`). `parse` still
decides whether an empty value is accepted (#304).
