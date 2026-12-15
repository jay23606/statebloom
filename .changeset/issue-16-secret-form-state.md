---
'@statebloom/view': minor
'@statebloom/ui': patch
---

`FormAssociatedElement` passes a separate restorable state as the second argument of
`ElementInternals.setFormValue`, taken from the new protected `restorableState(draft)` hook, on every
draft change and on submit. It defaults to `serializeFormValue(draft)`, so existing forms restore as
before; return `null` to keep a value out of the browser's session-history and session-restore data
while it is still submitted.

`input` with `type: 'password'` or an `autocomplete` of `current-password`, `new-password` or
`one-time-code`, `input-otp`, and those fields of `DeclarativeFormElement` no longer hand their value
to the browser as restorable state, and ignore a restored one, like a native password input. The
value is still submitted with the form.
