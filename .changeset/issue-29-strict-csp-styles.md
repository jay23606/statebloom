---
'@statebloom/view': minor
'@statebloom/ui': minor
'@statebloom/devtools': patch
---

`@statebloom/view`, `@statebloom/ui` and `@statebloom/devtools` now work under `Content-Security-Policy: style-src 'self'` without `style-src-attr 'unsafe-inline'`. Before, that policy blocked the `style` attributes they wrote, so the `<sb-slider>` thumb and range, the `progress()` fill, the `<sb-combobox>` listbox and date-picker dialog placement, the `OverlayElement` height cap, virtual-list cell clipping and the time-travel scrubber thumb rendered unstyled while their ARIA values stayed correct. These styles are now written through the CSSOM, which the policy allows.

New in `@statebloom/view`: `styleProperties`, an element-position directive (``<div ${styleProperties({ width: `${percent}%` })}>``) that sets inline style properties through the CSSOM in the same commit that renders the element, removes a property whose value becomes `undefined` or that leaves the map, and leaves properties it did not set alone. Its map type is exported as `StyleProperties`. Use it instead of a `style=${…}` binding, which a strict CSP blocks. Both entries, `@statebloom/view` and `@statebloom/view/view`, export it.

**Breaking:** the date-picker dialog (`[data-dp-dialog]`) no longer has a `style="position: fixed; margin: 0;"` attribute; it gets `position: fixed` and `margin: 0` from the `fixed` and `m-0` classes until `AnchorController` places it. The `style` attribute text of the `OverlayElement` `<dialog>`, the `<sb-combobox>` listbox, virtual-list cells, the slider thumbs, range and marks, and the `progress()` fill is now the browser's serialization of CSSOM writes (for example `width: 70%;`, and one `max-height` declaration on the dialog instead of two). Migration: load `@statebloom/ui`'s `styles.css` or scan its sources with Tailwind so the date-picker dialog's classes resolve, and assert inline styles in tests through `element.style.getPropertyValue(…)` or `getComputedStyle(…)` rather than `getAttribute('style')` text.
