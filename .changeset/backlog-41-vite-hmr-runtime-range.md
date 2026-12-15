---
'@statebloom/vite-hmr': patch
---

The `@statebloom/view` version range `statebloomDefineViewHmr()` checks at dev-server startup is now
read from the package's own `peerDependencies["@statebloom/view"]` instead of a second hand-kept
copy, so the check follows the range when `@statebloom/view` moves to a new version. `COMPATIBLE_RUNTIME_RANGE`
holds that range, `checkRuntimeCompatibility` and `assertRuntimeCompatibility` take an optional
`range`, and a prerelease runtime is accepted only when the range names a prerelease of the same
release.
