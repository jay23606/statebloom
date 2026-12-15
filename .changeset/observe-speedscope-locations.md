---
'@statebloom/observe': minor
---

`toSpeedscope` names each frame by its function and carries its `file`, `line` and `col`. The second
argument is now `SpeedscopeOptions` (a `ProfileWindow` plus optional `root`, `resolveLocation` and
`omitFrame`), so existing calls are unchanged. `root` makes locations relative, `resolveLocation`
maps them (for example through `sourceMapResolver`, a new dependency-free source-map reader), and
`omitFrame` leaves a harness's own frames out. Samples gain an optional `frames` list; new types
`CpuFrame`, `SourceLocation`, `ResolveLocation`, `SpeedscopeOptions`, `SpeedscopeFrame`,
`SourceMapV3` and `LoadedSourceMap`.
