---
'@statebloom/observe': minor
'@statebloom/local-first': minor
---

Queue-length gauges and inbound-network tracing. `@statebloom/observe` adds `recordGauge` (with
`GaugeOptions`), which emits an ok trace event carrying a `gauge` value, and `resourceUsage` reports
`queueLength` and `maxQueueLength` from those samples. In `@statebloom/local-first`, the store
handle gains an optional `trace` (the settings its spans use, present only while it traces);
`withTracing` and the write-path coordinator sample `worker/queued` and `intent/queued`, so an
offline intent backlog reads nonzero; and the new `traceNetwork(settings)` records snapshot
requests, stream connected time, connects and reconnects as `sync/*` spans.
