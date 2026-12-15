// scripts/lib/entry-point.mjs
//
// "Am I the process entry point?" — the ESM main-guard predicate, stated ONCE.
//
// WHY THIS EXISTS. Every CLI gate in scripts/ needs to run `main()` when invoked directly and stay
// inert when a test imports it. That question was once answered three different ways, and
// all three are wrong through a symlinked invocation path:
//
//   1. import.meta.url === `file://${process.argv[1]}`          (18 sites)
//   2. import.meta.url === pathToFileURL(process.argv[1]).href  (5 sites)
//   3. fileURLToPath(import.meta.url) === path.resolve(argv[1]) (5 sites)
//
// Node realpath-resolves `import.meta.url`; `process.argv[1]` is the LITERAL invocation path. When
// the two differ the guard is false, `main()` never runs, and the gate exits 0 having scanned
// nothing — the green-for-nothing shape the corpus-floor guards exist to eliminate, except reached by the
// entry guard rather than by the corpus. Measured on a gate, holding CI constant:
//
//     canonical:  rc=0  stdout=1013 bytes
//     symlinked:  rc=0  stdout=0 bytes      <-- scanned nothing, reported success
//
// Spelling 2 is the trap. `pathToFileURL` fixes CHARACTER ENCODING (spaces, `#`, non-ASCII, Windows
// drive paths — that is the fix, and it is a real fix), not symlinks. Measured through a
// symlink, spelling 2 is exactly as false as spelling 1. Adopting it repo-wide would have looked
// modern, passed a canonical-path test, and fixed nothing.
//
// REALPATH ALONE IS ALSO WRONG. Under `node --preserve-symlinks-main`, `import.meta.url` is NOT
// realpath-resolved — it keeps the symlinked path the module was loaded through. A realpath-only
// comparison is then false in precisely the case the realpath was added for. Measured on node
// v26.9.0 with a probe module reached through a symlinked directory:
//
//     invoked via         flag                        naive  p2fURL  realpath
//     canonical           (none)                      true   true    true
//     symlink             (none)                      false  false   true
//     symlink             --preserve-symlinks         false  false   true
//     symlink             --preserve-symlinks-main    true   true    false
//
// Note row 3, which is a correction to the obvious reading of Node.js's flag names and the reason
// this table is measured rather than quoted: `--preserve-symlinks` governs NON-MAIN resolution
// only and leaves the entry module realpath'd. `--preserve-symlinks-main` is the flag that moves
// `import.meta.url`. A test that exercised only the former would believe it had covered this mode
// while running the default one a second time.
//
// So the predicate accepts EITHER the direct URL or the realpath-resolved one. Neither alone is
// correct, and the union is not belt-and-braces — each arm is the only correct answer in one of
// the rows above.
//
// WHY UNCONDITIONALLY BOTH, rather than detecting the mode from `process.execArgv`. Detection was
// considered and rejected on FAILURE DIRECTION. `process.execArgv` does not contain options
// arriving via `NODE_OPTIONS`, and it is empty under a `tsx`/loader wrapper that re-execs, so a
// detector can conclude "not preserving symlinks" while Node is, pick the realpath arm alone, and
// return false for the real entry point — a SILENT NON-RUN, the exact defect this file exists to
// end. The union can only err the other way, and its false-positive case is narrow enough to state
// exhaustively: it needs `--preserve-symlinks-main` AND the same file loaded twice in one process,
// once as the entry through a symlinked path and once as an import through its canonical path.
// Node then instantiates two distinct modules, and the canonical copy would also see itself as the
// entry. Nothing in this repo passes either flag (grepped tree-wide), and no gate here is
// both an entry point and a canonical-path import of itself. If that combination ever arises, the
// symptom is a gate running twice — loud — not a gate not running at all.
//
// .mjs, NOT .ts, and that is load-bearing. The gates in scripts/ are invoked by plain `node`
// (`pnpm run check:*`) and cannot load a `.ts` helper, so a helper they share is `.mjs`, as
// scripts/lib/blank-js-comments.mjs already is. The JSDoc below is what a TypeScript consumer
// typechecks against (`allowJs: true`) — there is no second declaration file to drift.

import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/**
 * True when `moduleUrl` identifies the module Node was invoked to run.
 *
 * Call it as `isEntryPoint(import.meta.url)`; the invocation path is read from `process.argv[1]`
 * rather than passed in, because every call site would otherwise have to remember to pass it and
 * a site that forgot would fail silently in the one direction that matters.
 *
 * Never throws. Returns `false` for a REPL or `-e` evaluation (no `argv[1]`), and for an `argv[1]`
 * that no longer resolves on disk — in both cases the direct comparison has already been made, so
 * an unresolvable path only costs the realpath arm.
 *
 * @param {string} moduleUrl `import.meta.url` of the calling module.
 * @returns {boolean}
 */
export function isEntryPoint(moduleUrl) {
  const argv1 = process.argv[1];
  if (typeof argv1 !== 'string' || argv1.length === 0) return false;

  // Arm 1 — the path Node was handed, encoded the way import.meta.url encodes it. Correct under
  // --preserve-symlinks, and the only arm that can be correct there.
  if (moduleUrl === pathToFileURL(argv1).href) return true;

  // Arm 2 — the same path with symlinks resolved, which is what import.meta.url carries by
  // default. realpathSync throws ENOENT/ELOOP for a path that has since gone away; a guard that
  // threw there would turn a vanished argv[1] into a crash instead of a non-entry.
  try {
    return moduleUrl === pathToFileURL(realpathSync(argv1)).href;
  } catch {
    return false;
  }
}
