#!/usr/bin/env node
// scripts/statebloom-guards/lit-analyzer.mjs — type-checks the markup inside StateBloom's
// html`…` / raw`…` templates, which tsc does not look inside: an unknown attribute or event, a value
// bound to an incompatible property, or a custom element used without importing its module.
//
// Usage: node scripts/statebloom-guards/lit-analyzer.mjs [--root <dir>]   (pnpm run check:lit-analyzer)
// Exit: 0 clean; 1 the analyzer reported an error; 2 the analyzer did not run to a result (missing,
// crashed, or killed), which is an outage, never a pass.
//
// Scope: every .ts file under packages/ui/src and packages/view/src (tests excluded) that holds an
// html`` or raw`` template, minus the runtime's own template machinery (virtual-list.ts, render.ts,
// index.ts in packages/view/src), which implements templates rather than authoring them.
// Rules and the analyzer's extra HTML data: scripts/statebloom-guards/lit-analyzer/tsconfig.json.
// lit-analyzer 2.0.3 needs the classic TypeScript API, so it resolves typescript 6 through
// pnpm-workspace.yaml's packageExtensions.
//
// Files go to the CLI in batches of 20: given a long file list the CLI analyses the whole tsconfig
// program instead, with spurious findings on files nobody asked about.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isEntryPoint } from '../lib/entry-point.mjs';
import { isTestFile, listFiles, parseOptions, REPO_ROOT, rootFrom, runGuard } from './lib.mjs';

const CONFIG_DIR = join(REPO_ROOT, 'scripts/statebloom-guards/lit-analyzer');
const ROOTS = ['packages/ui/src', 'packages/view/src'];
const RUNTIME_INTERNAL = new Set([
  'packages/view/src/virtual-list.ts',
  'packages/view/src/render.ts',
  'packages/view/src/index.ts',
]);
const TEMPLATE_TAG = /(?:html|raw)`/;
const BATCH_SIZE = 20;
const SUMMARY = /\d+ problems? in \d+ files?/;

/** The workspace root's lit-analyzer binary, else whatever `lit-analyzer` is on PATH. */
function analyzer() {
  const local = join(REPO_ROOT, 'node_modules/.bin/lit-analyzer');
  return existsSync(local) ? local : 'lit-analyzer';
}

/** The root-relative files this guard hands to the analyzer. */
export function templateFiles(root) {
  return listFiles(
    root,
    ROOTS,
    (rel) => rel.endsWith('.ts') && !isTestFile(rel) && !RUNTIME_INTERNAL.has(rel)
  ).filter((rel) => TEMPLATE_TAG.test(readFileSync(join(root, rel), 'utf8')));
}

function main(argv) {
  const root = rootFrom(parseOptions(argv, ['root']));
  const bin = analyzer();
  const files = templateFiles(root);
  if (files.length === 0) {
    console.error(
      `lit-analyzer: no template files under ${ROOTS.join(', ')}; refusing to report green.`
    );
    return 2;
  }
  console.log(`lit-analyzer: analysing ${files.length} template file(s).`);
  let findings = false;
  for (let i = 0; i < files.length; i += BATCH_SIZE) {
    const batch = files.slice(i, i + BATCH_SIZE).map((rel) => join(root, rel));
    const result = spawnSync(bin, batch, {
      cwd: CONFIG_DIR,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });
    const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
    process.stdout.write(output);
    if (result.error) {
      console.error(
        `lit-analyzer: cannot run lit-analyzer (${result.error.message}); run 'pnpm install'.`
      );
      return 2;
    }
    if (result.status === 0) continue;
    // A signal, or an exit without the analyzer's summary line, means the analysis never finished.
    if (result.signal !== null || result.error || !SUMMARY.test(output)) {
      console.log(
        `lit-analyzer: the analyzer did not finish (${result.signal ?? result.error?.message ?? `exit ${result.status}`}). ` +
          'This is an outage, not a result: nothing was verified. If it crashed at load, check that lit-analyzer resolves typescript 6.'
      );
      return 2;
    }
    findings = true;
  }
  if (findings) {
    console.log(
      'FAIL lit-analyzer: type errors in lit-html templates; fix the bindings reported above.'
    );
    return 1;
  }
  console.log('OK lit-analyzer: no template errors.');
  return 0;
}

if (isEntryPoint(import.meta.url))
  await runGuard('lit-analyzer', () => main(process.argv.slice(2)));
