#!/usr/bin/env node
// scripts/statebloom-guards/baseline-expiries.mjs — every Baseline `newly` fallback in StateBloom has
// an unexpired, correctly computed deletion date (adrs/0011-baseline-support-floor.md).
// The ledger, its format and its rules: scripts/statebloom-guards/baseline-fallback-expiries.tsv.
// The fallback-file column lists one repo-relative path, or several separated by `|` when one
// feature's fallback lives in more than one file; every listed file must exist.
//
// Usage: node scripts/statebloom-guards/baseline-expiries.mjs [--root <dir>] [--ledger <file>] [--today YYYY-MM-DD]
//   (pnpm run check:baseline-expiries)
//   --root    where fallback paths resolve (default: the repository root)
//   --ledger  the ledger to check (default: <root>/scripts/statebloom-guards/baseline-fallback-expiries.tsv)
//   --today   the date expiry is evaluated against (default: today, UTC)
// Exit: 0 every outstanding fallback is dated and unexpired; 1 a violation; 2 bad usage.
// A missing ledger fails: it is indistinguishable from "no fallbacks", which is what is being checked.

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isEntryPoint } from '../lib/entry-point.mjs';
import { parseOptions, rootFrom, runGuard, UsageError } from './lib.mjs';

const LEDGER = 'scripts/statebloom-guards/baseline-fallback-expiries.tsv';
// Baseline's definition of `widely`: 30 months after the low date (ADR-0011 §3).
export const WIDELY_MONTHS = 30;
// Separates the files of one row's fallback-file column; no repository path contains it.
const FILE_SEPARATOR = '|';

const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Shape and calendar validity: 2026-02-30 is not a date. */
export function isRealDate(s) {
  const m = /^(\d{4})-(0[1-9]|1[0-2])-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = Number(m[3]);
  return d >= 1 && d <= daysInMonth(Number(m[1]), Number(m[2]));
}

/** `date` + `months`, clamped to the target month's last day. */
export function addMonths(date, months) {
  const [y, m, d] = date.split('-').map(Number);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const day = Math.min(d, daysInMonth(ny, nm));
  return `${String(ny).padStart(4, '0')}-${String(nm).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Checks a ledger's text. `exists(path)` answers whether a fallback file is present.
 * @returns {{ failures: string[], rows: { feature: string, expiry: string, file: string }[] }}
 */
export function checkLedger(text, { ledger, today, exists }) {
  const failures = [];
  const rows = [];
  text.split('\n').forEach((raw, i) => {
    const line = raw.replace(/\r$/, '');
    if (line === '' || line.startsWith('#')) return;
    const at = `${ledger}:${i + 1}`;
    const [feature = '', low = '', expiry = '', file = '', ...rest] = line.split('\t');
    const detail = rest.join('\t');
    if (!feature || !low || !expiry || !file || !detail) {
      failures.push(
        `${at}: expected 5 tab-separated fields (feature-id, baseline-low-date, expiry, fallback file, what-gets-deleted).`
      );
      return;
    }
    if (!/^[a-z0-9][a-z0-9._-]*$/.test(feature)) {
      failures.push(`${at}: '${feature}' is not an api.webstatus.dev feature id.`);
      return;
    }
    if (!isRealDate(low)) {
      failures.push(`${at}: baseline-low-date '${low}' is not a real YYYY-MM-DD date.`);
      return;
    }
    if (!isRealDate(expiry)) {
      failures.push(`${at}: expiry '${expiry}' is not a real YYYY-MM-DD date.`);
      return;
    }
    const missing = file.split(FILE_SEPARATOR).find((f) => !exists(f));
    if (missing !== undefined) {
      failures.push(
        `${at}: fallback file '${missing}' does not exist; update the row with the code, or delete both.`
      );
      return;
    }
    const expected = addMonths(low, WIDELY_MONTHS);
    if (expiry !== expected) {
      failures.push(
        `${at}: '${feature}' records expiry ${expiry}, but ${low} + ${WIDELY_MONTHS} months is ${expected}. ` +
          `Re-verify the low date: curl -s https://api.webstatus.dev/v1/features/${feature} | jq .baseline`
      );
      return;
    }
    if (rows.some((r) => r.feature === feature)) {
      failures.push(`${at}: '${feature}' already has a row; one feature, one expiry.`);
      return;
    }
    // Zero-padded ISO dates compare correctly as strings.
    if (expiry < today) {
      failures.push(
        `'${feature}' reached Baseline \`widely\` on ${expiry}; its fallback is dead weight. ` +
          `Delete the fallback in ${file} and this row together: ${detail}`
      );
      return;
    }
    rows.push({ feature, expiry, file });
  });
  return { failures, rows };
}

function main(argv) {
  const options = parseOptions(argv, ['root', 'ledger', 'today']);
  const root = rootFrom(options);
  const ledger = options.ledger ? resolve(options.ledger) : join(root, LEDGER);
  const today = options.today ?? new Date().toISOString().slice(0, 10);
  if (!isRealDate(today)) throw new UsageError(`--today '${today}' is not a YYYY-MM-DD date`);
  if (!existsSync(ledger)) {
    console.log(`FAIL baseline-expiries: ${ledger} not found; refusing to report green.`);
    return 1;
  }
  const { failures, rows } = checkLedger(readFileSync(ledger, 'utf8'), {
    ledger: options.ledger ?? LEDGER,
    today,
    exists: (file) => existsSync(join(root, file)),
  });
  if (failures.length > 0) {
    for (const f of failures) console.log(`FAIL ${f}`);
    console.log('FAIL baseline-expiries: see adrs/0011-baseline-support-floor.md.');
    return 1;
  }
  console.log(
    `OK baseline-expiries: ${rows.length} outstanding \`newly\` fallback(s), all unexpired.`
  );
  for (const r of rows) console.log(`    ${r.feature}  (delete by ${r.expiry}, in ${r.file})`);
  return 0;
}

if (isEntryPoint(import.meta.url))
  await runGuard('baseline-expiries', () => main(process.argv.slice(2)));
