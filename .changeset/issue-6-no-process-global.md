---
'@statebloom/view': patch
---

`createVirtualList` and `createTable` no longer throw `ReferenceError: process is not defined` in hosts with no `process` global, such as an unbundled import-map or worker consumer. The rank-identity diagnostic is skipped there, and still fires in development builds.
