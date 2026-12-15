---
'@statebloom/observe': patch
---

Fix the production gate for `instrument()`, `startSpan()`, `traced()` and `recordGauge()`: it now reads the bare `process.env.NODE_ENV` expression, so bundlers that replace that exact text (such as `@rollup/plugin-replace`) turn tracing off by default in production bundles. Before, those bundles kept tracing on by default.
