// The store worker of `data-dir.browser.test.ts`, wired as an application's: a store core over a
// real engine that knows nothing of removing its data directory, shared between tabs by
// `createMultiTabRuntime`, or driven directly when the worker's URL has `?single`. With `&online`
// the server answers each write, and its id is posted on the `sent` channel.
import { asEntityId, asIntentId } from '@statebloom/core';
import {
  bootCoordinator,
  createBaseTableSink,
  createMultiTabRuntime,
  openEngine,
  StoreOwnerError,
  wipeStore,
  type PgliteEngine,
  type StoreCore,
  type StoreEvent,
  type StoreRequest,
  type SyncSink,
  type WritePathCoordinator,
} from '../../internal.js';

const SCHEMA = {
  sql: `CREATE TABLE intents (
  id uuid PRIMARY KEY,
  entity_id uuid NOT NULL,
  workspace_id uuid NOT NULL,
  change jsonb NOT NULL,
  expected_revision integer NOT NULL,
  audit_label text NOT NULL,
  status text NOT NULL,
  server_revision integer,
  conflict_snapshot jsonb,
  ts bigint NOT NULL
);

CREATE TABLE notes (
  id uuid PRIMARY KEY,
  revision integer NOT NULL,
  title text NOT NULL
);
`,
  version: 1,
};

const query = new URLSearchParams(self.location.search);
const sent = query.has('online') ? new BroadcastChannel('sent') : undefined;

function createStoreCore(emit: (event: StoreEvent) => void): StoreCore {
  let engine: PgliteEngine | undefined;
  let coordinator: WritePathCoordinator<{ title: string }> | undefined;
  let sink: SyncSink | undefined;
  let workspaceId: Extract<StoreRequest, { kind: 'boot' }>['workspaceId'] | undefined;

  const boot = async (req: Extract<StoreRequest, { kind: 'boot' }>): Promise<void> => {
    workspaceId = req.workspaceId;
    engine = await openEngine({ dataDir: req.dataDir });
    try {
      coordinator = await bootCoordinator<{ title: string }>({
        engine,
        schema: SCHEMA,
        submit: {
          submit: (intent) => {
            if (sent === undefined) return new Promise(() => {}); // offline: stays unsent
            sent.postMessage(intent.id);
            return Promise.resolve({
              type: 'ack',
              serverRevision: intent.expectedRevision + 1,
              rebaseSiblings: true,
            });
          },
        },
        userId: req.userId,
        workspaceId,
        ...(req.takeOver === undefined ? {} : { takeOver: req.takeOver }),
      });
    } catch (error) {
      if (!(error instanceof StoreOwnerError)) throw error;
      emit({ kind: 'error', message: error.message, context: { failure: error.failure } });
      return;
    }
    sink = createBaseTableSink(engine, [{ table: 'notes', columns: ['title'] }]);
    emit({ kind: 'ready', timing: { phases: {}, totalMs: 0 }, warm: false });
  };

  return {
    async handle(req) {
      if (req.kind === 'boot') await boot(req);
      else if (req.kind === 'emit') {
        await coordinator?.emit({
          ...req.spec,
          id: asIntentId(req.spec.id),
          entityId: asEntityId(req.spec.entityId),
        });
        emit({ kind: 'emitted', intentId: req.spec.id });
      } else if (req.kind === 'sync' && req.syncId !== undefined) {
        await sink?.applyChanges(req.table, req.changes);
        emit({ kind: 'synced', syncId: req.syncId });
      } else if (req.kind === 'wipe' && engine && coordinator && workspaceId) {
        await wipeStore({ coordinator, engine, schema: SCHEMA, workspaceId });
        await engine.close();
        emit({ kind: 'closed' });
      } else if (req.kind === 'dispose') {
        await engine?.close();
        emit({ kind: 'closed' });
      }
    },
    async dispose() {},
  };
}

const emitToTab = (event: StoreEvent): void => self.postMessage(event);

if (query.has('single')) {
  const core = createStoreCore(emitToTab);
  let queue = Promise.resolve();
  self.onmessage = (e: MessageEvent<StoreRequest>) => {
    queue = queue.then(() => core.handle(e.data));
  };
} else {
  const runtime = createMultiTabRuntime({
    createCore: createStoreCore,
    emitToTab,
    locks: navigator.locks,
    openChannel: (name) => new BroadcastChannel(name),
  });
  self.onmessage = (e: MessageEvent<StoreRequest>) => runtime.handleTabRequest(e.data);
}
