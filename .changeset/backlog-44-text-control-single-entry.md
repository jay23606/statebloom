---
'@statebloom/ui': minor
---

**Breaking:** `<sb-input>`, `<sb-input-otp>` and `<sb-textarea>` submit one form entry when both a
host `name` attribute and `configuration.name` are set. The host is the only submitter, so the inner
native control is rendered without a `name` and `configuration.name` is no longer submitted; before,
the form held two entries, one from each. With no host `name` (or an empty one), `configuration.name`
names the inner control as before.
Migration: a form that read the entry under `configuration.name` while also setting a different host
`name` reads it under the host `name` instead; set only the one name you want submitted.
