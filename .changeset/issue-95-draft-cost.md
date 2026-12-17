---
'@statebloom/view': minor
'@statebloom/ui': patch
---

`FormAssociatedElement` serialises the draft once per edit instead of twice: the protected `restorableState(draft, formValue)` hook now receives the `serializeFormValue(draft)` result as `formValue` and returns it by default. An override that takes only `draft` still works. A submit stores the restorable state computed at the last edit again instead of recomputing it. `isDirty` is compared once after each draft or baseline change and cached, not at every render. `DeclarativeFormElement` without a password or one-time-code field no longer serialises its draft a second time for the restorable state (#95).

New protected hook `restoresFormState()` (default `true`): return `false` for a form whose draft should never come back on Back, tab reopen, session restore or autofill. The browser is then given no restorable state, `restorableState` is not called, and a state handed back is ignored; the submission value is unchanged (#95).
