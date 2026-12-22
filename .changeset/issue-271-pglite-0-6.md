---
'@statebloom/local-first': patch
---

The optional `@electric-sql/pglite` peer accepts 0.6 as well as 0.5 (`^0.5.12 || ^0.6.0`) (#271). PGlite 0.6 runs Postgres 19 and cannot open a persistent `dataDir` that 0.5 (Postgres 18) wrote: `openEngine` rejects and leaves the directory as it was. An application that moves to 0.6 lets `flush` send the unsent writes on 0.5 first, then boots with a new `dataDir`, syncs again and calls `removeDataDir` on the old one. The README has the steps, in "Moving a stored database to PGlite 0.6".
