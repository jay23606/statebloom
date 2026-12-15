// The sync feed seam behind which sync adapters sit. Any implementation (a sync transport, a test
// fake, a native feed) satisfies this; the store cannot tell which.
export type Unsubscribe = () => void;

export type RowChange =
  | { op: 'upsert'; row: Record<string, unknown> }
  | { key: Record<string, unknown>; op: 'delete' }
  | { op: 'reset' };

export interface SyncSink {
  /** Apply an authoritative batch of changes for a table into the store. */
  applyChanges(table: string, changes: ReadonlyArray<RowChange>): Promise<void>;
}

export interface SyncSource {
  /** Begin streaming changes for the granted scope into the sink. */
  start(sink: SyncSink): Promise<Unsubscribe>;
}
