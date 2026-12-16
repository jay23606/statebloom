# @statebloom/local-first

`@statebloom/local-first` is the local-first data layer: a local store with optimistic writes that sync to a server.

The generic, app-agnostic data-layer core of the host app's desktop-native architecture: local store
handle, projection registry, optimism-as-join intent machine, write-path coordinator, schema
loader, and sync. It contains no app-specific code, so another app can build the same
optimistic, local-first write path on it without forking any of it.

The host app is the kernel's **first consumer, not its only intended one** — see
[`examples/reference-consumer`](../../examples/reference-consumer) for a second, structurally
unrelated app ("Marks", a bookmark manager) built on this package alone.

## Two entry points

| Entry point                        | For                                                                                                                                                                                             | Stability                   |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| `@statebloom/local-first`          | Ordinary feature/write-path code: projection contracts, the intent machine, the write-path coordinator, `EntityMutationAdapter`, `optimisticEntity`, the schema loader, the store handle, sync. | Stable, curated public API. |
| `@statebloom/local-first/internal` | A composition root wiring its own store worker: the PGlite engine handle, the Kysely query builder, the windowed-delta differ, workspace eviction.                                              | Deeper, less-stable seam.   |

`src/index.guard.test.ts` pins what the `@statebloom/local-first` entry exports: it fails when an
export names an app entity, or when one of the deliberately excluded adapters or sources returns.
The other two generic-core packages, `@statebloom/view` (signals + owned renderer) and `@statebloom/boundaries`
(boundary contract types), sit alongside this one; together the three form the whole kernel.

Compatibility and deprecation expectations for this entry-point table are defined in
[ADR-0040, the StateBloom changelog and breaking-change policy](../../adrs/0040-statebloom-changelog-and-pre-1-0-breaking-changes.md).

## External dependencies

The kernel's external runtime dependencies match `package.json`:

- **PGlite** (`@electric-sql/pglite`) — the local SQL engine (`engine.ts`, behind `@statebloom/local-first/internal`).
  An **optional peer dependency** (`^0.5.12`): only `@statebloom/local-first/internal`'s `openEngine` loads it, so
  install it yourself (`npm i @electric-sql/pglite`) if you import `/internal`; the root entry (`createLocalStore`,
  the intent machine) never does and `npm i @statebloom/local-first` does not install it.
- **Kysely** (`kysely`) — typed query building (`client-db.ts`, behind `@statebloom/local-first/internal`).
- **Zod** (`zod`) — contract parsing at the boundary (`intent/store.ts`; the worker and multi-tab
  messages in `protocol.ts` and `multitab/protocol.ts`).

Sibling workspace dependencies (`@statebloom/core`, `@statebloom/observe`, `@statebloom/boundaries`) supply common types, observability hooks, and boundary contracts.

## Tracing across the worker boundary

`createStore({ …, trace: {} })` traces the boundaries the page crosses with `traced()` from
`@statebloom/observe`: boot (with the worker's `createBootTimer` phases as child spans), intent emit,
sync send and ack, store query, projection frame delivery (queue time is the wait for the frame), and
the other requests it posts. Each span's context rides on the request as its optional `trace` field
(`encodeTraceContext`); the page's spans land in `trace.buffer` (a fresh buffer by default), and
`inspect()` merges them into the snapshot's `traces`. Omit `trace`, or pass `enabled: false`, and each
call site costs one null check; with `enabled` omitted, the dev/production gate of `traced()` applies.

A worker joins the trace by wrapping its store core factory:
`withTracing((emit, begin) => createCore(emit, begin), { sink })` (from
`@statebloom/local-first/internal`) opens a `worker/<kind>` span for each request as a child of the
request's `trace`, hands the core that span's context as the request's `trace`, and stamps the
events the core emits for it, so the page's handling of a reply joins the same trace. The core calls
`begin(req)` (`BeginRequest`) when it starts a request and runs the request it returns; the span
opens there, and its `queuedMs` is the wait since the request reached `handle`. A request the core
never begins has no span. The write-path coordinator takes `trace` too: its persist and submit spans
are children of the context the intent was emitted with (`NewIntent.trace`), kept in memory, so a
write flushed later still joins the trace of the action that made it. The submit's `queuedMs` is
the intent's wait since its emit or its last requeue, and the persist's is its wait behind earlier
emits' writes. Every wait is read on the span `clock` of the realm that queues the work. Work still
waiting has no span yet, so both queues also sample their length as a gauge (`recordGauge`) each
time it changes: `worker/queued` counts the requests given to `handle` and not yet begun, and
`intent/queued` the intents in `queued` status, an offline backlog included.

While the store traces, its handle carries the settings its spans use as `store.trace` (absent
otherwise), so code beside the store records into the same buffer. `traceNetwork(store.trace)` is
how a sync adapter records the inbound network: `request('snapshot')` per fetch, the stream's
connected time from `connected`, `alive` (a heartbeat), `dropped` and `stopped`, and each connect or
reconnect, its wait to connect as `queuedMs`, from `connecting` and `refused`. Every span is
`sync/<op>`, and a failure is an error of kind `sync` with a fixed message (`stream dropped`,
`connect refused` or `request failed`). The `reason` the adapter passes is the error's `cause`,
which the trace event leaves out, so a server's answer that quotes user data stays out of the trace.

A missing or malformed `trace` yields no parent and never throws (`traceParent`); a peer that predates
the field ignores it. The `intents` row is unchanged: it has no trace column, so a row rehydrated by a
later boot starts its own trace.

## Several tabs on one data directory

When several tabs open the same `dataDir`, the worker that holds the Web Lock for it leads and runs
the store core; the others relay their requests to it, and receive its events, over a
`BroadcastChannel` named `statebloom:<dataDir>` (`multitab/`). The channel has no authentication.
Every script on the same origin that knows the data directory name can read the deltas and acks
sent to the other tabs and post requests, evictions included, as if it were one of them.

The runtime parses each message it receives against the protocol schemas (`channelMessageSchema`
in `multitab/protocol.ts`) and drops one that does not match with a `[multitab]` console warning,
so a malformed message never reaches the leader or a follower. That protects against malformed
messages, not against a hostile script on the same origin, which can post well-formed ones. Treat
every script the origin serves as able to read and change the local store.

## Bring your own entity

Wiring a new entity (your own projections, commands, and overlay descriptor) onto the
kernel is shown end to end, as a worked and executable example, in
[`examples/reference-consumer`](../../examples/reference-consumer):

```bash
pnpm --filter reference-consumer test
```

## Sync and conflict policy

This section states what the package does and does not do when a write meets a server. Each claim
names the code or test that proves it; paths are relative to `src/`. The same statement is on the
docs site as [Sync and conflict policy](https://docs.statebloom.dev/local-first-sync/).

### Conflict policy: the server decides, the client never merges

- A write is an intent that carries the `expectedRevision` of the row it was computed against
  (`intent/machine.ts`, `NewIntent`). The server compares it with the row's current revision.
- A stale revision comes back as a `conflict` result with the server's current row. The intent is
  rejected, the optimistic overlay stops applying so the projection returns to the server value, and
  the conflict is recorded. The change is never applied silently. Proof: `intent/machine.test.ts`
  ("I4: a stale expectedRevision surfaces a conflict and never silently applies"),
  `intent/coordinator.test.ts` ("surfaces a conflict from the API and rolls the projection back to
  base").
- `resolveConflict` (`intent/conflict.ts`) lists the fields whose attempted value differs from the
  server's and the revision gap. What happens next is the application's choice: the coordinator keeps
  the conflict until `resolveConflict(intentId)` clears it, and an overwrite is a new intent emitted
  at the server's revision (`intent/coordinator.test.ts`, "exposes surfaced conflicts and resolves
  them").
- A refusal that is not a conflict (a 4xx or 5xx other than the retryable statuses) reverts the
  overlay and is recorded as a reject until `acknowledgeReject` (`intent/coordinator.test.ts`,
  "surfaces a plain reject"). A retryable status (408, 429, 502, 503, 504) keeps the overlay and
  requeues the write; the coordinator re-flushes automatically up to `DEFAULT_RETRY_ATTEMPT_CAP`
  (3) times, after which the write stays queued until the next flush (`intent/bindings.test.ts`,
  "408/429/502/503/504 -> retry"; `intent/coordinator.test.ts`, "requeues on a retry verdict (load
  shed), preserving the optimistic overlay, and auto-replays after the scheduled delay" and "stops
  auto-scheduling once the retry attempt cap is reached, but keeps the intent queued (not
  rejected)").
- Between two queued local writes to one entity, a later write replaces an earlier one only when it
  writes every key the earlier one wrote. Otherwise both stay queued, in order, each with its own
  `expectedRevision` (`intent/machine.ts`, `supersededBy`; `intent/coordinator.test.ts`, "an offline
  edit survives the next edit of a different field; same-field edits still supersede; durable rows
  match memory").
- A write queued behind another write to the same entity is rebased onto the revision the earlier
  write produced, so a client does not conflict with itself. A foreign write in between still
  conflicts (`intent/coordinator.test.ts`, "rebases the coexisting queued intent onto its
  predecessor ack" and "still conflicts when a foreign write lands between the ack and the queued
  intent flush").
- Synced rows are authoritative: an upsert from the sync feed replaces the base row, and an intent
  stops overlaying once the base reaches its revision (`intent/machine.test.ts`, "I1/I5").
- `createSyncBackSink` and `createSyncBackSinks` read the key and version of each synced row from
  `idColumn` and `revisionColumn` (defaults `'id'` and `'revision'`). Pass the same names as the
  table's `EntityOverlayDescriptor`, one pair per `SyncBackSinkEntry`; an upsert without a string
  id or numeric revision in those columns is skipped with one `console.warn` per batch.

There is no CRDT, no operational transform and no automatic field-level merge. Concurrent edits to
different fields of one row still conflict, because the revision is per row.

### The server is bring-your-own

The package ships no server, no wire format and no transport. The application supplies:

- `IntentSubmitPort.submit(intent)` (`intent/coordinator.ts`), which sends one write and returns
  `ack`, `reject`, `conflict` or `retry`. `createHttpIntentSubmitPort` and `toServerResult`
  (`intent/bindings.ts`) map HTTP statuses onto those results for a REST-style server; the table is
  pinned by `intent/bindings.test.ts` (`toServerResult`).
- A `SyncSource` (`sync/sync-source.ts`), which streams `upsert`, `delete` and `reset` row changes
  into the store. Any feed that satisfies the interface works.
- A server that keeps a per-row revision starting at 1, rejects a write whose expected revision is
  stale, and reports the revision a write produced. Revision 0 means "no row yet" and marks a create,
  so a base row or synced row at revision 0 is refused (`createLog`, `syncBase`, `createLocalStore`),
  and an edit of an existing row with `expectedRevision` 0 throws. A server that numbers from 0 must
  add one before its rows reach the client. Submits are replayed after a crash, so the server must treat
  a repeated `intent_id` as the same write (`intent/bindings.ts`, `bootCoordinator`).

### Schema changes discard the local database

The client schema is a DDL string plus a version number, both owned by the application
(`ClientSchema`, `schema-loader.ts`). The loader creates tables with `CREATE TABLE IF NOT EXISTS`,
so it never alters an existing table. It stamps the version and a hash of the DDL in
`statebloom_meta`.

- `discardStaleSchema` compares the stamped version and DDL hash with the current ones. On a
  mismatch of either it drops every table the DDL defines and the stamp, and the application reloads the schema and re-syncs from
  the server. It does not migrate rows. A fresh database or one at the current version is left alone
  (`schema-loader.test.ts`, "leaves a fresh DB and a same-version DB untouched"). A changed DDL
  under an unchanged version is stale too (`schema-loader.test.ts`, "drops the tables and keeps the
  intents when only the DDL changed"); comment and whitespace changes are not, and a database
  stamped before the hash existed is judged on its version alone.
- Before the drop it reads the intent log, the only copy of writes the server has not seen, and
  returns the rows on `preservedIntents` with `intentCount`. The application re-inserts them after
  `loadSchema`; they then replay (`schema-loader.test.ts`, "returns the queued intents and their
  count; they replay after loadSchema").
- `bootCoordinator` takes an optional `schema`. With it, boot discards a stale schema, loads the
  schema, re-inserts the preserved intents and stamps the new version in one transaction, then
  rehydrates the log and starts a `flush` of the queued writes without awaiting it
  (`schema-loader.test.ts`, "discards a stale schema, replays the preserved intents and flushes
  them", and the suite "bootCoordinator schema upgrade is one atomic unit"). A boot that stops or
  fails inside the transaction leaves the
  previous schema and its intent log, and the next boot retries the upgrade
  (`schema-loader.test.ts`, "bootCoordinator keeps the preserved intents when the boot dies after
  the drop"). A preserved conflict keeps its `conflict_snapshot` (`schema-loader.test.ts`, "a
  preserved conflict keeps its conflict_snapshot across a schema-upgrade boot"). Without
  `schema`, calling `discardStaleSchema` and restoring the intents is the application's job.

### Offline behaviour

- Reads and writes go to the local PGlite store, so they need no network. An emitted intent is
  persisted before `emit` resolves (`intent/coordinator.test.ts`, "runs command → intent → ack →
  sync-back → GC, persisting each transition").
- If `submit` throws, the intent returns to `queued`, the batch stops, and the error goes to
  `onSubmitError`. The next `flush` replays it (`intent/coordinator.test.ts`, "requeues a pending
  intent when the transport fails, then replays it on the next flush").
- Queued writes survive a reload and are sent in the order they were made, a create before its edits
  (`intent/bindings.test.ts`, "sends the create before the edit after a reload, and both confirm"
  and "replays same-millisecond edits in emit order after a reload"). A write that was in flight
  when the worker died is returned to `queued` on boot and sent again (`intent/bindings.test.ts`,
  "replays a write the worker died holding in flight, and keeps its optimistic overlay").
- Durability is that of the `dataDir` given to the engine; an in-memory directory does not survive a
  reload.
- The package does not detect connectivity. The application calls `flush` on reconnect and at boot
  (`intent/coordinator.ts`, retry notes on `IntentRetrying`).
- Leaving a workspace (`evictWorkspace`) deletes its intents and rows, including unsent writes
  (`intent/coordinator.test.ts`, `coordinator.evictWorkspace`).

### Open limitations

- No automatic merge of concurrent edits; every stale write is surfaced to the application.
- Conflicts are per row, not per field.
- Schema changes discard and re-sync the local database. A client that is offline when its schema
  changes has nothing to read until it syncs again.
- The package does not detect connectivity. Without `bootCoordinator`'s `schema` option the
  application calls `discardStaleSchema` and restores the preserved intents itself.
- Writes are not guaranteed to be idempotent by the package; that depends on the server's handling of
  `intent_id`.
- No server is provided, so there is no reference implementation of the revision check in this
  package.

## What this package does _not_ do

No concrete projection, mutation adapter, or schema is baked in. `SYNC_TABLES`, the client DDL, and
every concrete projection (task-window, comments, risk-signals, …) are supplied by the consumer —
the host app's own bindings live in the host app. This package imports no app
code; `packages/local-first/src/index.guard.test.ts` enforces that mechanically.
