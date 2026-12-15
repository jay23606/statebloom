---
'@statebloom/ui': minor
---

**Breaking:** assigning a `DeclarativeFormElement` configuration now throws an `Error` naming the field when a field `name` is empty, contains a lone surrogate, or is used by more than one field. A lone-surrogate name used to throw a `URIError` ("URI malformed") from `encodeURIComponent` while the form rendered its control and error-slot ids; an empty or duplicate name rendered, but fields shared one draft entry and one control id. A rejected configuration changes nothing: the element keeps the previous one. Names with spaces, `%` or astral characters are still accepted and percent-encoded into one id token. Migration: give every field a unique, non-empty, well-formed `name`.
