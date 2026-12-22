---
'@statebloom/ui': minor
---

**Breaking:** in `tokens.json`, the token `destructive.DEFAULT` is now `destructive.$root`, DTCG's
name for a group's root token, so design tools name it `destructive` instead of
`destructive-default`. CSS custom properties and utilities are unchanged. Migration: code that reads
`tokens.json` or references `{destructive.DEFAULT}` uses `destructive.$root` (#314).
