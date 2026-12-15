---
'@statebloom/view': patch
'@statebloom/ui': patch
---

Toasts and `announce()` speech now work while a modal `OverlayElement` (`dialog()`, `drawer()`) is open. Everything outside an open modal dialog is inert and left out of the accessibility tree, so a toast raised from a `DialogAction.onSelect` had dead buttons and was not announced. `ToasterElement` and the `announce()` live regions now move into the topmost open modal dialog and return to their original place when it closes, by any route, including removal. A move keeps each toast's remaining time and never moves focus. Where the browser has the Popover API, the moved toast stack is shown in the top layer, so a drawer's slide-in `transform` does not pull it into the drawer. A non-modal overlay, or a modal the page opens itself with `showModal()`, does not take them. `DialogAction.onSelect`'s documentation now says a toast raised while the dialog is open is shown and announced inside it.
