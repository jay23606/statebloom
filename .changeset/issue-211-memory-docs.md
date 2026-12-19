---
'@statebloom/local-first': patch
---

The `@statebloom/local-first` README has a new section, "Online-first hosts on `memory://`", and the Local-first data guide links to it. It says which parts of the durable model do nothing on an in-memory engine (the owner and schema stamps, rehydration, quarantine and downgrade refusal), the minimum wiring (`userId`, a schema `version`, the `intents.conflict_snapshot` column, and eviction with `'revoked'` versus `'teardown'`), and what still applies there (supersede and rebase rules, eviction, the outbox continuing past one failing write, and `EmitError`). Closes #211.
