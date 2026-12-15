#!/usr/bin/env node
// scripts/check-statebloom-generated.mjs — regenerate StateBloom's generated artifacts and fail when a
// committed one was stale.
//
// Usage (from the repository root, same command in the monorepo and the exported repository):
//   node scripts/check-statebloom-generated.mjs           regenerate, then compare; exit 1 on drift
//   node scripts/check-statebloom-generated.mjs --write   regenerate only (the remedy for drift)
//
// Regeneration is `gen:api` then `gen:counts` in `site/`, installing `site/`'s dependencies with
// `npm ci` when they are missing (scripts/lib/statebloom-generated.mjs, `generateDocs`). It rewrites
// `packages/*/API.md`, `packages/view/help-exports.json`, `site/src/pages/api/**` (gitignored), and
// stamps the counts into the marked regions of `site/public/llms.txt` and `packages/view/README.md`
// (committed). The check fails when a committed file changed or a generated file was not produced.
// Exit: 0 clean; 1 drift or a generator failure, each named with the command that fixes it.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  checkGenerated,
  GENERATE_DOCS_COMMAND,
  generateDocs,
} from './lib/statebloom-generated.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const unknown = args.filter((arg) => arg !== '--write');
if (unknown.length > 0) {
  console.error(`check-statebloom-generated: unknown argument(s): ${unknown.join(' ')}`);
  console.error('usage: node scripts/check-statebloom-generated.mjs [--write]');
  process.exit(2);
}

try {
  if (args.includes('--write')) {
    generateDocs({ root });
    console.log('check-statebloom-generated: regenerated; review `git diff` and commit the result');
  } else {
    const stale = await checkGenerated({ root, generate: () => generateDocs({ root }) });
    if (stale.length > 0) {
      console.error(
        `check-statebloom-generated: ${stale.length} generated artifact(s) out of date:`
      );
      for (const { path, reason } of stale) console.error(`  ${path} ${reason}`);
      console.error(`Regenerate with \`${GENERATE_DOCS_COMMAND}\` and commit the committed files.`);
      process.exit(1);
    }
    console.log('check-statebloom-generated: ok (every generated artifact matches its source)');
  }
} catch (error) {
  console.error(`check-statebloom-generated: ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}
