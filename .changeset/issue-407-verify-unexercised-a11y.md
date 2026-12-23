---
'@statebloom/testing': patch
'create-statebloom': patch
---

`statebloom-verify` now lists under "Not exercised", on every run, the accessibility checks it does not make, each with a check to do by hand: keyboard operation, focus order, content that opens on interaction, other routes and views, and the wording of alt text and accessible names. A passing run no longer reads as covering them (#407). The scaffold's `AGENTS.md` and README say so too.
