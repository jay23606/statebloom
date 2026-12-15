---
'@statebloom/view': patch
---

`AccordionTrigger` leaves an editable control nested inside it to that control: Enter, Space and
clicks on an `input`, `textarea`, `select`, `contenteditable` region or form-associated custom
element inside a trigger no longer toggle the item and are not cancelled, so the space a user types
there is kept. Keys and clicks on the rest of the trigger still toggle it.
