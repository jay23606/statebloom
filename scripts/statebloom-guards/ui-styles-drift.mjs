#!/usr/bin/env node
// scripts/statebloom-guards/ui-styles-drift.mjs — packages/ui/styles.css, the generated no-build
// island stylesheet, still equals what @tailwindcss/cli produces from its sources
// (packages/ui/styles.entry.css, packages/ui/src, packages/view/src). See packages/ui/README.md,
// "No-build / island styling".
//
// Usage: node scripts/statebloom-guards/ui-styles-drift.mjs [--styles <file>]   (pnpm run check:ui-styles-drift)
//   --styles  compare this file instead of packages/ui/styles.css (the negative-control test plants
//             drift in a copy rather than in the tree)
// Exit: 0 in sync; 1 drift; 2 the guard could not run (the generator or formatter failed).
//
// Method: run `gen:styles:stdout` in packages/ui, format the output with oxfmt (the checked-in file
// is formatted on commit), drop the checked-in file's hand-written banner (everything before
// @tailwindcss/cli's own `/*! tailwindcss` licence line) and compare.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { isEntryPoint } from '../lib/entry-point.mjs';
import { parseOptions, REPO_ROOT, runGuard } from './lib.mjs';

const UI_DIR = join(REPO_ROOT, 'packages/ui');

/** The checked-in stylesheet from @tailwindcss/cli's banner line on; the hand banner above it is not drift. */
export function stripBanner(css) {
  const at = css.search(/^\/\*!/m);
  return at === -1 ? css : css.slice(at);
}

function run(command, args, cwd) {
  return spawnSync(command, args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

function main(argv) {
  const options = parseOptions(argv, ['styles']);
  const checkedIn = options.styles ? resolve(options.styles) : join(UI_DIR, 'styles.css');
  const generated = run('pnpm', ['run', '--silent', 'gen:styles:stdout'], UI_DIR);
  if (generated.status !== 0) {
    console.error(
      `ui-styles-drift: @tailwindcss/cli failed to generate styles.css:\n${generated.stderr}`
    );
    return 2;
  }
  const dir = mkdtempSync(join(tmpdir(), 'statebloom-ui-styles-'));
  try {
    const fresh = join(dir, 'styles.css');
    writeFileSync(fresh, generated.stdout);
    const fmt = run('pnpm', ['exec', 'oxfmt', '--write', fresh], REPO_ROOT);
    if (fmt.status !== 0) {
      console.error(
        `ui-styles-drift: oxfmt failed on the generated stylesheet:\n${fmt.stderr}${fmt.stdout}`
      );
      return 2;
    }
    const expected = readFileSync(fresh, 'utf8');
    const actual = stripBanner(readFileSync(checkedIn, 'utf8'));
    if (actual === expected) {
      console.log(
        'OK ui-styles-drift: packages/ui/styles.css matches what @tailwindcss/cli generates.'
      );
      return 0;
    }
    const committed = join(dir, 'checked-in.css');
    writeFileSync(committed, actual);
    const diff = run('diff', ['-u', committed, fresh], dir);
    console.log((diff.stdout ?? '').split('\n').slice(0, 80).join('\n'));
    console.log('FAIL ui-styles-drift: packages/ui/styles.css has drifted from its sources.');
    console.log('     It is generated; regenerate it: pnpm --filter @statebloom/ui run gen:styles');
    return 1;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (isEntryPoint(import.meta.url))
  await runGuard('ui-styles-drift', () => main(process.argv.slice(2)));
