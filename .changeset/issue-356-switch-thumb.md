---
'@statebloom/ui': patch
---

With only the prebuilt `styles.css` (no Tailwind preflight), the `sb-switch` thumb now stays inside
its track, the `sb-checkbox` indeterminate mark keeps its width, and the `sb-date-picker` month
arrows keep their icon size. The switch thumb now rests the same distance from the track's end when
on as when off, 2px further in than before, with or without preflight (#356).
