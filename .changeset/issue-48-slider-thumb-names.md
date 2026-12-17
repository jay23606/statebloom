---
'@statebloom/ui': minor
---

The two thumbs of a range `slider` now have different accessible names. New `lowerLabel` and
`upperLabel` options (defaults `Minimum` and `Maximum`) are announced after the slider's own name, for
example "Price Minimum". **Breaking:** in range mode `valueText` is a function
`(value: number, index: 0 | 1) => string` and each thumb gets its own `aria-valuetext`; a string would
have been announced on both thumbs. Migration: replace a range `valueText: 'text'` with
`valueText: (value) => ...`. A single-thumb `valueText` still takes a string and also accepts
`(value) => string`. A range thumb now always has an `aria-label`, so a test that selected a thumb by
the bare slider name needs the thumb name too. (#48)
