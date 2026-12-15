---
'@statebloom/view': patch
---

A page that loads `@statebloom/view` without a bundler, through an import map, no longer needs entries for `@statebloom/observe` or `@statebloom/core` unless it imports them itself. The `view:flush` and `view:commit` render spans are now loaded with a dynamic import, only where `process.env.NODE_ENV` can be read and is not `'production'`. They start recording once that import settles, after the modules importing the package have run, so a render scheduled from a traced op before then renders without its two spans.
