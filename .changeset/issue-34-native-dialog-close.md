---
'@statebloom/view': patch
---

`OverlayElement` now completes a close it did not start. When the browser force-closes a modal after
repeated Escape (including on a `dismissable: false` overlay), or a `<form method="dialog">` or script
calls `dialog.close()`, the overlay releases the page scroll lock, dispatches `overlay-close`, calls
`onClose` once and restores focus. Before, the page stayed scroll-locked and `onClose` never ran. A
close that does not pass through the overlay skips `beforeClose`, so a `drawer()` closed that way does
not play its exit slide.
