---
'@statebloom/ui': minor
---

**Breaking:** `<sb-input>`, `<sb-input-otp>` and `<sb-textarea>` (`InputElement`, `InputOtpElement`,
`TextareaElement`) hand the form the raw string, like a native text control, instead of the JSON of
their draft. A host `name` attribute now submits `123456` where it submitted `{"value":"123456"}`, an
empty value submits an empty string, and `serializedFormValue` reads the same string. The restorable
state is unchanged, so a state saved by an earlier version still restores, and a password or
one-time code is still never restorable.
Migration: a handler that parsed the JSON (`JSON.parse(value).value`) reads the string directly.
