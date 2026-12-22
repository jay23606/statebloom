---
'@statebloom/view': minor
'@statebloom/ui': patch
---

**Breaking:** `FormAssociatedElement` no longer lays every member of a restored form state over the
draft. A saved member is used only when the draft has that key and its current value is `null` or
`undefined` or has the same JSON type; unknown keys, other types and `__proto__` are ignored, so a
state saved by an older deploy cannot put a wrong value or prototype into the draft. The new protected
`restoresMember(name, value, draft)` hook declares or validates the members to restore. Migration: an
optional member that `createDraft` leaves out, or one that starts with a value and can become `null`,
is no longer restored by default: list the optional one as `undefined` in `createDraft`, or accept
either in `restoresMember`.

`DeclarativeFormElement` restores each declared field whose saved value suits the field's kind, also
when `initialValues` leaves the field out, and ignores members that are neither a field nor in the
draft. Migration: list a conditional field, one that `onDraftChange` adds to `fields` later, in
`initialValues`, or its saved value is dropped on restore ([#286](https://github.com/statebloom/statebloom/issues/286)).
