---
'@statebloom/testing': patch
---

The tools `statebloom-verify` starts (`tsc`, `lit-analyzer`, `oxlint`, `ast-grep`, `vitest`,
`statebloom-help`) no longer inherit `NODE_PATH`, so a tool that resolves its own dependencies
through CommonJS cannot pick up a copy the app never installed. The rest of the environment
(`PATH`, `FORCE_COLOR`, the CI variables) is passed on unchanged.
