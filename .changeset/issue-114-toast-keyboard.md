---
'@statebloom/view': minor
---

**Breaking:** an `error` toast and a toast with an `action` no longer close on a timer. They stay until
the user dismisses them, unless the call passes an explicit `duration`; pass `duration: 5000` to keep the
old 5-second close. A plain success toast still closes after 5 seconds. A toast that stays until
dismissed no longer holds up the queue: the first queued toast that has a timer shows beside it.

`<sb-toaster>` is now reachable from the keyboard. F6 moves focus to the newest toast, and F6 or Escape
inside the stack moves it back to the element that had focus. Dismissing or actioning a toast that holds
focus moves focus to the next toast, then back to that element, then to the `main` landmark, instead of
leaving it on `<body>`. While a modal dialog is open, focus stays inside the dialog. (#114)
