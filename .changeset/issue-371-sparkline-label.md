---
'@statebloom/ui': minor
---

`sparkline()` takes an optional third argument, `{ label }`. With a `label`, the chart is exposed as
an image with that name (`role="img"` and `aria-label` on the `<svg>`, and on the placeholder shown
without enough data) instead of being hidden from assistive technology. Without one, the output is
unchanged. The new `SparklineOptions` type names the option (#371).
