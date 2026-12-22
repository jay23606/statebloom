---
'@statebloom/ui': patch
---

A date picker configured with a date that does not exist, such as `value: '2026-02-31'`, starts empty and
submits `''`; it used to submit the impossible date. A range with such an end, and a preset built from
one, read as no range (#287).
