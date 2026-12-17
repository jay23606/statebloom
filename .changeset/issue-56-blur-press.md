---
'@statebloom/view': patch
'@statebloom/ui': patch
---

A live-validated field (in `DeclarativeFormElement`, an `inputMode: 'email'` input or one with `liveValidate: true`) blurred by a mouse press on Submit or Cancel no longer swallows that click. Its error, and the summary above the fields, used to render on `mousedown` and move the button before `mouseup`, so the first click did nothing. A `FormAssociatedElement` now renders the error of a blur that happens during a pointer press inside the form once the press ends: on the `click` it produces, or after `pointerup`/`pointercancel`. A blur from the keyboard still renders the error at once (#56).
