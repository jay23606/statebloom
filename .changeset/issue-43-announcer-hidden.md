---
'@statebloom/view': patch
---

`announce()` live regions now hide themselves with CSSOM-written styles (a one-pixel clipped box, set through `el.style.setProperty`) instead of relying on a Tailwind `sr-only` class that the package does not ship. In an app with no Tailwind, such as a scaffolded project, announcements no longer render as page text. The regions still carry the `sr-only` class as an extra hook, and the styles stay allowed under a CSP without `'unsafe-inline'`.
