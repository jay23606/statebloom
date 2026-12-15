---
'@statebloom/local-first': minor
---

**Breaking:** revisions start at 1 and 0 means "no row yet". `createLog`, `syncBase`, `syncBaseBatch`
and `createLocalStore` throw for a base row with `revision` below 1, and `createIntent`,
`dispatch` and `emit` throw for `expectedRevision` 0 when the entity already has a base row. An edit
of a revision-0 row used to read as a create and silently supersede queued edits to other fields.
Migration: a server that numbers revisions from 0 adds one to every revision before it reaches
the client, and seeded base rows start at revision 1.
