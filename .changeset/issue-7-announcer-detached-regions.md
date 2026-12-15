---
'@statebloom/view': patch
---

`announce()` keeps speaking after `document.body` is replaced or emptied (Turbo Drive, htmx body swaps, Astro view transitions). It re-appends a live region that was detached from the document before writing, so route-change, toast and form-error announcements no longer go silent for the rest of the session.
