#!/usr/bin/env node
// scripts/statebloom-guards/size-budget.mjs — hold `@statebloom/view/view` to the gzip budget in
// `packages/view/size-budget.json` (`entryGzipBytes`).
//
// Usage: node scripts/statebloom-guards/size-budget.mjs [--root <dir>]   (pnpm run check:size-budget)
// Exit: 0 within the budget; 1 over budget, or so far under it that the budget no longer binds;
//       2 the check could not run (no built entry, a malformed budget file).
// Needs `packages/view` built (`pnpm --filter @statebloom/view build`): it measures `dist/view.js`.
//
// What is measured, defined here once (the view README and DESIGN.md say the same): esbuild bundles
// `packages/view/dist/view.js` for the browser as one ES module with nothing external (so `lit-html`
// is counted), minified, `import.meta.env.DEV` false and `PROD` true as in a production build; the
// size is that output gzipped at level 9.
//
// Rules: the size may not exceed the budget (remedy: cut the bytes, or raise the budget in the same
// change and say why). The budget may not exceed the size by more than 10%, so it keeps constraining
// growth (remedy: lower `entryGzipBytes` to the suggested value, which is the size plus 5%, rounded up
// to 50 bytes).

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { isEntryPoint } from '../lib/entry-point.mjs';
import { parseOptions, rootFrom, runGuard, UsageError } from './lib.mjs';

const ENTRY = 'packages/view/dist/view.js';
const BUDGET_FILE = 'packages/view/size-budget.json';
/** The budget may exceed the measured size by at most this fraction of the size. */
export const MAX_SLACK = 0.1;
/** A suggested replacement budget leaves this fraction of headroom above the size. */
const SUGGESTED_HEADROOM = 0.05;
const ROUND_TO = 50;

/**
 * The `entryGzipBytes` of a budget file's text; a positive integer or a thrown `UsageError`.
 * @param {string} text
 */
export function parseBudget(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new UsageError(`${BUDGET_FILE} is not valid JSON: ${error.message}`);
  }
  const bytes = data?.entryGzipBytes;
  if (!Number.isInteger(bytes) || bytes <= 0) {
    throw new UsageError(`${BUDGET_FILE}: "entryGzipBytes" must be a positive integer.`);
  }
  return bytes;
}

/** The budget to record for a measured size: the size plus 5%, rounded up to 50 bytes. */
export function suggestedBudget(measured) {
  return Math.ceil((measured * (1 + SUGGESTED_HEADROOM)) / ROUND_TO) * ROUND_TO;
}

/**
 * Compares a measured gzip size with the budget.
 * @param {number} measured
 * @param {number} budget
 * @returns {{ ok: boolean, message: string }}
 */
export function evaluateBudget(measured, budget) {
  const fmt = (n) => n.toLocaleString('en-US');
  const diff = measured - budget;
  if (diff > 0) {
    return {
      ok: false,
      message: `over budget: ${fmt(measured)} bytes gzip, budget ${fmt(budget)}, ${fmt(diff)} over. Cut bytes, or raise entryGzipBytes in ${BUDGET_FILE} and justify it.`,
    };
  }
  if (budget > measured * (1 + MAX_SLACK)) {
    return {
      ok: false,
      message: `budget too loose: ${fmt(measured)} bytes gzip, budget ${fmt(budget)}, ${fmt(-diff)} under (more than ${MAX_SLACK * 100}%). Lower entryGzipBytes in ${BUDGET_FILE} to ${fmt(suggestedBudget(measured))}.`,
    };
  }
  return {
    ok: true,
    message: `${fmt(measured)} bytes gzip, budget ${fmt(budget)}, ${fmt(-diff)} under.`,
  };
}

/** Gzip level 9 size of the minified production bundle of the built entry. */
export async function measureEntry(root) {
  const entry = join(root, ENTRY);
  if (!existsSync(entry)) {
    throw new UsageError(`${ENTRY} is missing; build packages/view first.`);
  }
  const { outputFiles } = await build({
    entryPoints: [entry],
    bundle: true,
    minify: true,
    format: 'esm',
    platform: 'browser',
    write: false,
    logLevel: 'silent',
    define: { 'import.meta.env.DEV': 'false', 'import.meta.env.PROD': 'true' },
  });
  return gzipSync(outputFiles[0].contents, { level: 9 }).length;
}

async function main(argv) {
  const root = rootFrom(parseOptions(argv, ['root']));
  const file = join(root, BUDGET_FILE);
  if (!existsSync(file)) throw new UsageError(`${BUDGET_FILE} is missing.`);
  const budget = parseBudget(readFileSync(file, 'utf8'));
  const { ok, message } = evaluateBudget(await measureEntry(root), budget);
  (ok ? console.log : console.error)(`size-budget: ${message}`);
  return ok ? 0 : 1;
}

if (isEntryPoint(import.meta.url)) await runGuard('size-budget', () => main(process.argv.slice(2)));
