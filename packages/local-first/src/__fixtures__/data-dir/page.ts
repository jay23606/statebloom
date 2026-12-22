// The page of `data-dir.browser.test.ts`: one tab's store handle, and a scan of what the browser
// stores for the origin.
import { asWorkspaceId } from '@statebloom/core';
import { createStore, removeDataDir, type StoreHandle } from '../../index.js';

/** The text the tests write to the store and look for in browser storage. */
export const MARKER = 'marker-7f3a9c51-private-note';

export interface Stored {
  /** The names of the origin's IndexedDB databases. */
  databases: string[];
  /** The paths of the directories at the top of the origin's private file system. */
  directories: string[];
  /** Whether any stored value or file contains {@link MARKER}. */
  hasMarker: boolean;
}

export interface OpenOptions {
  dataDir: string;
  /** With {@link single}: the server answers each write, and {@link harness.sent} records it. */
  online?: true;
  /** Drive the store core directly, without `createMultiTabRuntime`. */
  single?: true;
  takeOver?: true;
  userId?: string;
}

const WS = asWorkspaceId('7d1f3c2a-5b6e-4f80-9a1b-2c3d4e5f6a7b');
const latin1 = new TextDecoder('latin1');
const containsMarker = (bytes: BufferSource): boolean => latin1.decode(bytes).includes(MARKER);

let store: StoreHandle | undefined;
let storeWorker: Worker | undefined;
const sent: string[] = [];
new BroadcastChannel('sent').onmessage = (e: MessageEvent<string>) => sent.push(e.data);
let heldDatabase: IDBDatabase | undefined;
let heldFile: FileSystemWritableFileStream | undefined;
const failures: unknown[] = [];

function opened(): StoreHandle {
  if (store === undefined) throw new Error('the page has no open store');
  return store;
}

function done<T>(request: IDBRequest<T>): Promise<T> {
  const { promise, reject, resolve } = Promise.withResolvers<T>();
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
  return promise;
}

async function databaseHasMarker(name: string): Promise<boolean> {
  const db = await done(indexedDB.open(name));
  try {
    for (const table of db.objectStoreNames) {
      const rows = db.transaction(table).objectStore(table);
      for (const row of (await done(rows.getAll())) as { contents?: Uint8Array<ArrayBuffer> }[]) {
        if (row.contents !== undefined && containsMarker(row.contents)) return true;
      }
    }
    return false;
  } finally {
    db.close();
  }
}

async function directoryHasMarker(directory: FileSystemDirectoryHandle): Promise<boolean> {
  for await (const { kind, name } of directory.values()) {
    if (kind === 'directory') {
      if (await directoryHasMarker(await directory.getDirectoryHandle(name))) return true;
    } else {
      const file = await (await directory.getFileHandle(name)).getFile();
      if (containsMarker(await file.arrayBuffer())) return true;
    }
  }
  return false;
}

const harness = {
  removeDataDir,
  /** The `context.failure` of every `onWorkerError` this page's store reported. */
  failures: () => failures,
  async open(options: OpenOptions): Promise<void> {
    const query = options.single ? `?single${options.online ? '&online' : ''}` : '';
    const worker = new Worker(`/worker.js${query}`, { type: 'module' });
    storeWorker = worker;
    store = await createStore({
      dataDir: options.dataDir,
      userId: options.userId ?? 'user-a',
      worker,
      workspaceId: WS,
      ...(options.takeOver === undefined ? {} : { takeOver: options.takeOver }),
    });
    store.onWorkerError((_, context) => failures.push(context?.['failure']));
  },
  /** Stores the marker twice: in a synced row and in an unsent write. */
  async write(): Promise<void> {
    const id = '5e8a1b2c-3d4e-4f5a-8b6c-7d8e9f0a1b2c';
    await opened().applyChanges('notes', [
      { op: 'upsert', row: { id, revision: 1, title: MARKER } },
    ]);
    await opened().emit({
      id: crypto.randomUUID(),
      entityId: id,
      change: { title: `${MARKER} edited` },
      expectedRevision: 1,
      auditLabel: 'note.title.update',
      ts: 1,
    });
  },
  /**
   * Emits `count` writes at once and terminates the store worker as the `after`th resolves, with
   * the rest in flight. Returns the ids of the writes whose `emit` resolved.
   */
  async emitAndKill(count: number, after: number): Promise<string[]> {
    const resolved: string[] = [];
    const killed = Promise.withResolvers<void>();
    for (let i = 0; i < count; i++) {
      const id = crypto.randomUUID();
      void opened()
        .emit({
          id,
          entityId: crypto.randomUUID(),
          change: { title: `note ${i}` },
          expectedRevision: 0,
          auditLabel: 'note.create',
          ts: i + 1,
        })
        .then(() => {
          resolved.push(id);
          if (resolved.length !== after) return;
          storeWorker?.terminate();
          killed.resolve();
        }, killed.reject);
    }
    await killed.promise;
    return resolved;
  },
  /** The ids of the writes an `online` store's server received. */
  sent: () => sent,
  /** Opens a connection to `database`, outside any store, until {@link release}. */
  async holdDatabase(database: string): Promise<void> {
    heldDatabase = await done(indexedDB.open(database));
  },
  /** Locks a file in the access handle pool of `opfs-ahp://<directory>` until {@link release}. */
  async holdPoolFile(directory: string): Promise<void> {
    const root = await navigator.storage.getDirectory();
    const data = await (await root.getDirectoryHandle(directory)).getDirectoryHandle('data');
    heldFile = await (await data.getFileHandle('held', { create: true })).createWritable();
  },
  async release(): Promise<void> {
    heldDatabase?.close();
    await heldFile?.abort();
  },
  destroy: () => opened().destroy(),
  wipe: () => opened().wipe(),
  /** What the browser stores for the origin. Call it with every store closed. */
  async stored(): Promise<Stored> {
    const databases = (await indexedDB.databases()).flatMap(({ name }) => name ?? []).sort();
    let hasMarker = false;
    for (const name of databases) hasMarker ||= await databaseHasMarker(name);
    // Playwright's WebKit fails this call in a context without a profile on disk.
    const root = await navigator.storage.getDirectory().catch(() => undefined);
    const directories: string[] = [];
    if (root !== undefined) {
      for await (const name of root.keys()) directories.push(name);
      hasMarker ||= await directoryHasMarker(root);
    }
    return { databases, directories: directories.sort(), hasMarker };
  },
};

export type Harness = typeof harness;

Object.assign(globalThis, { harness });
