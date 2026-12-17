---
'@statebloom/view': minor
---

Holding Enter or Space on an `sb-accordion-trigger` or an `sb-toggle` now toggles it once instead of
at the key-repeat rate. The open trigger of a single accordion without `collapsible` reports
`aria-disabled="true"` (it still takes focus and stays out of `:state(disabled)`). `AccordionContext`
gains the `openLocked` signal that drives it. `sb-toggle-group` gains `orientation` (`horizontal`
default, or `vertical`). **Breaking:** a horizontal toggle group no longer moves focus on ArrowUp and
ArrowDown, and a vertical one no longer moves it on ArrowLeft and ArrowRight; the unused pair is left
to the page. Migration: add `orientation="vertical"` to a group laid out in a column. (#125)
