#!/usr/bin/env node
// Judges the gallery exception lists after a sharded run of check:gallery.
//
// CI runs `check:gallery --browser <engine> --report <file>` once per engine, each on its own
// runner, so no one run can tell whether an entry of scripts/gallery-axe-exceptions.json or
// scripts/gallery-check-exceptions.json is stale. This script reads every report in a directory,
// requires that together they cover every engine, theme and section, sums each entry's matches and
// fails for each entry nothing matched. scripts/lib/gallery-stale.mjs holds the rules; a full
// `pnpm check:gallery` applies the same ones to its own run. Entries with `when` are judged by the
// macOS run they name, not here.
//
// Usage: node scripts/check-gallery-stale.mjs --reports <dir>
// Exit code: 0 every entry matched, 1 a stale entry, 2 usage or setup error (no report, reports
// from different checkouts, or the reports do not cover a full run).
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { parseCliArgsOrExit } from './lib/cli-args.mjs';
import { coverageGaps, mergeReports, staleFailures } from './lib/gallery-stale.mjs';

const USAGE = 'Usage: node scripts/check-gallery-stale.mjs --reports <dir>';

async function main() {
  const { values } = parseCliArgsOrExit({ reports: { type: 'string' } }, { usage: USAGE });
  if (values.reports === undefined) {
    console.error(USAGE);
    process.exit(2);
  }
  const dir = String(values.reports);
  const files = (await readdir(dir)).filter((name) => name.endsWith('.json')).sort();
  if (files.length === 0) {
    console.error(`check-gallery-stale: no *.json report in ${dir}`);
    process.exit(2);
  }
  const reports = await Promise.all(
    files.map(async (name) => JSON.parse(await readFile(join(dir, name), 'utf8')))
  );
  let merged;
  try {
    merged = mergeReports(reports);
  } catch (error) {
    console.error(`check-gallery-stale: ${error instanceof Error ? error.message : error}`);
    process.exit(2);
  }
  const gaps = coverageGaps(merged);
  if (gaps.length > 0) {
    console.error(
      `check-gallery-stale: ${files.join(', ')} do not cover a full run; missing ${gaps.join(', ')}.`
    );
    process.exit(2);
  }
  const failures = staleFailures(merged);
  for (const line of failures) console.error(line);
  console.log(
    failures.length === 0
      ? `check-gallery-stale: ${merged.exceptions.length} axe and ${merged.checkExceptions.length} check exception(s) from ${files.length} report(s), none stale`
      : 'check-gallery-stale FAILED'
  );
  process.exitCode = failures.length === 0 ? 0 : 1;
}

main().catch((error) => {
  console.error('check-gallery-stale: unhandled error:', error);
  process.exitCode = 1;
});
