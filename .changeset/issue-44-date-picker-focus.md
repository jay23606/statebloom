---
'@statebloom/ui': patch
---

The `date-picker` calendar dialog now keeps focus inside it, as the WAI-ARIA Date Picker Dialog
pattern requires. It carries `aria-modal="true"`, Tab and Shift+Tab wrap at its first and last
control instead of leaving it open over the page, and Escape closes it wherever focus is (including
`<body>` after a click on the dialog's text) and returns focus to the trigger. Focus that moves to an
element outside the picker closes the dialog (#44).
