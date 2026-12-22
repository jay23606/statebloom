---
'@statebloom/local-first': patch
---

`createMultiTabRuntime` elects one leader for every spelling of a browser `dataDir`: tabs that open `idb://notes` and `idb://./notes` now share a lock and a channel instead of running two engines on one database (#330). The lock and channel are named after the path without empty, `.` and `..` segments, so their names stay the same for a `dataDir` that has none. For a `dataDir` that has some, a tab still on the previous version does not share them: close or reload every tab when you upgrade.
