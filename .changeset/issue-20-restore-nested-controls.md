---
'@statebloom/ui': patch
---

`DeclarativeFormElement` now shows a restored form state in its nested `<sb-input>` and
`<sb-textarea>` fields. Before, a `formStateRestoreCallback` after configuration updated the draft but
left the typed text on screen, so the form submitted values the user could not see. A restore that is
ignored leaves the fields alone, and secret fields are still neither restored nor cleared.
