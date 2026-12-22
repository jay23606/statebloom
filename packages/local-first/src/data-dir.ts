// Removes a store's data directory from browser storage, for sign-out. Deleting rows or dropping
// tables leaves their bytes in PGlite's data files and write-ahead log, which script on the origin
// can read; only removing the directory takes them away.
//
// PGlite exports neither a delete nor the names it stores under, so they are repeated here, as
// PGlite 0.5.17 and 0.6.3 have them (`parseDataDir`, `IdbFs`, `OpfsAhpFS` and `Memfs2OpfsFS`):
//   - `idb://<path>`: the IndexedDB database named after the mount point, `/pglite/<path>` with
//     empty, `.` and `..` segments resolved by Emscripten's `FS.lookupPath` (`..` can leave
//     `/pglite`). The OPFS calls refuse a `.` or `..` segment, so nothing is stored under one.
//   - `opfs-ahp://<path>`: the OPFS directory `<path>`, holding `state.txt` and `data/`.
//   - `memfs2opfs://<path>`: the OPFS directory `<path>`, holding the Postgres data directory.
//   - `memory://`, or any of the above with an empty path: in memory.
// `data-dir.browser.test.ts` opens each in real browsers and fails when PGlite stores elsewhere.

/** How long a removal waits for the last holder of the directory to let go of it. */
const REMOVE_TIMEOUT_MS = 5000;
const RETRY_MS = 50;

// Fixed texts: a `dataDir` often names a user, so no message quotes it.
const IN_USE =
  '[store] the data directory was not removed in time: another tab or worker may still have it open';
const REFUSED = '[store] the browser failed to remove the data directory';
const NOT_BROWSER_STORAGE =
  '[store] the data directory is not in browser storage: the application has to remove it';

/**
 * Delete everything PGlite stored for `dataDir` (`idb://`, `opfs-ahp://` or `memfs2opfs://`) in this
 * browser. Resolves without doing anything when nothing is stored or the directory is in memory
 * (`memory://`).
 *
 * `StoreHandle.wipe` does this by itself. Call it after `wipeStore` in a host that runs its own
 * engine without `createStore`, or to try again when `wipe()` rejected. Close the engine first, and
 * let no other tab open the directory meanwhile. It waits 5 s for a connection that is still open,
 * then rejects; the browser still deletes an `idb://` directory once its last connection closes, and
 * a boot of that `dataDir` waits until it has. It rejects for a directory outside browser storage
 * (a file system path), which it cannot remove.
 */
export async function removeDataDir(dataDir: string): Promise<void> {
  if (dataDir === '' || dataDir.startsWith('memory://')) return;
  const stored = browserPath(dataDir);
  if (stored === undefined) throw new Error(NOT_BROWSER_STORAGE);
  const { path, scheme, segments } = stored;
  if (path === '') return;
  try {
    if (scheme === 'idb') await deleteDatabase(`/${mountPoint(segments).join('/')}`);
    else await removeDirectory(segments, scheme === 'opfs-ahp');
  } catch (error) {
    if (error instanceof Error && error.message === IN_USE) throw error;
    throw new Error(REFUSED, { cause: error });
  }
}

/**
 * One spelling for every `dataDir` that PGlite opens as the same browser storage, so that tabs
 * which spell it differently agree on its lock and channel. A path without empty, `.` or `..`
 * segments is returned as it is. So is a directory in memory or outside browser storage.
 */
export function canonicalDataDir(dataDir: string): string {
  const stored = browserPath(dataDir);
  if (stored === undefined || stored.path === '') return dataDir;
  const { scheme, segments } = stored;
  // An empty path would mean in memory: the root of an OPFS scheme keeps its slash.
  if (scheme !== 'idb') return `${scheme}://${segments.join('/') || '/'}`;
  const [root, ...rest] = mountPoint(segments);
  if (root === 'pglite') return `idb://${rest.join('/') || '.'}`;
  return `idb://${['..', ...(root === undefined ? [] : [root]), ...rest].join('/')}`;
}

/** The parts of a `dataDir` in browser storage; `undefined` for any other. */
function browserPath(
  dataDir: string
): { path: string; scheme: string; segments: readonly string[] } | undefined {
  const [, scheme, path] = /^(idb|opfs-ahp|memfs2opfs):\/\/(.*)$/s.exec(dataDir) ?? [];
  if (scheme === undefined || path === undefined) return undefined;
  // Both OPFS file systems ignore empty path segments, and so does `FS.lookupPath`.
  return { path, scheme, segments: path.split('/').filter(Boolean) };
}

/** The path where PGlite mounts `idb://<path>`, and so the name of its database. */
function mountPoint(segments: readonly string[]): readonly string[] {
  const resolved = ['pglite'];
  for (const segment of segments) {
    if (segment === '..') resolved.pop();
    else if (segment !== '.') resolved.push(segment);
  }
  return resolved;
}

/** The browser runs the deletion once every connection to the database has closed. */
async function deleteDatabase(name: string): Promise<void> {
  const { promise, reject, resolve } = Promise.withResolvers<void>();
  const request = indexedDB.deleteDatabase(name);
  request.onsuccess = () => resolve();
  request.onerror = () => reject(request.error);
  const timer = setTimeout(() => reject(new Error(IN_USE)), REMOVE_TIMEOUT_MS);
  try {
    await promise;
  } finally {
    clearTimeout(timer);
  }
}

async function removeDirectory(segments: readonly string[], accessHandlePool: boolean) {
  const name = segments.at(-1);
  if (name === undefined) throw new Error('the OPFS root is not removed');
  const deadline = performance.now() + REMOVE_TIMEOUT_MS;
  let parent = await navigator.storage.getDirectory();
  try {
    for (const segment of segments.slice(0, -1)) parent = await parent.getDirectoryHandle(segment);
    if (accessHandlePool) {
      // Only what PGlite created: `opfs-ahp://notes/b` is another store inside `opfs-ahp://notes`.
      // `state.txt` goes first: a store without it boots empty, one without its files fails to boot.
      const directory = await parent.getDirectoryHandle(name);
      await removeEntry(directory, 'state.txt', deadline);
      await removeEntry(directory, 'data', deadline, { recursive: true });
    }
  } catch (error) {
    if (isDomError(error, 'NotFoundError')) return; // nothing is stored
    throw error;
  }
  try {
    await removeEntry(parent, name, deadline, { recursive: !accessHandlePool });
  } catch (error) {
    // Something else is stored in the directory, which stays for it.
    if (!(accessHandlePool && isDomError(error, 'InvalidModificationError'))) throw error;
  }
}

/** Removes an entry if it exists, retrying while an access handle to a file of it is still open. */
async function removeEntry(
  directory: FileSystemDirectoryHandle,
  name: string,
  deadline: number,
  options?: FileSystemRemoveOptions
): Promise<void> {
  for (;;) {
    try {
      await directory.removeEntry(name, options);
      return;
    } catch (error) {
      if (isDomError(error, 'NotFoundError')) return;
      if (!isDomError(error, 'NoModificationAllowedError')) throw error;
      if (performance.now() > deadline) throw new Error(IN_USE, { cause: error });
    }
    const { promise, resolve } = Promise.withResolvers<void>();
    setTimeout(resolve, RETRY_MS);
    await promise;
  }
}

const isDomError = (error: unknown, name: string): boolean =>
  error instanceof DOMException && error.name === name;
