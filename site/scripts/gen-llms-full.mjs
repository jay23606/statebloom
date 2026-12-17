#!/usr/bin/env node
// gen-llms-full.mjs
//
// Post-build step: writes dist/llms-full.txt, the text of every page site/public/llms.txt lists
// (the llmstxt.org "full" companion). Every page's text is its Markdown mirror, dist/<slug>.md
// (dist/index.md for the home page), which gen-markdown-mirrors.mjs writes for every page, so run
// after it. The file is build output only: nothing is committed, so nothing can drift.
//
// Usage: run after `npx astro build` and `npm run gen:md-mirrors`; see the `gen:llms-full` npm script.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE_URL } from './lib/site-url.mjs';
import { buildLlmsFull, LLMS_FULL_FILE, listedPages } from './lib/llms-full.mjs';

const SITE_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST_DIR = join(SITE_ROOT, 'dist');

if (!existsSync(DIST_DIR)) {
  console.error(`gen-llms-full: ${DIST_DIR} does not exist; run "npx astro build" first.`);
  process.exit(1);
}

function readPage(slug) {
  const markdown = join(DIST_DIR, `${slug === '' ? 'index' : slug}.md`);
  if (existsSync(markdown)) return readFileSync(markdown, 'utf8');
  throw new Error(
    `gen-llms-full: llms.txt lists "${slug}", which has no Markdown mirror in dist/ (run gen:md-mirrors after the build)`
  );
}

const llmsText = readFileSync(join(SITE_ROOT, 'public', 'llms.txt'), 'utf8');
try {
  const out = buildLlmsFull(llmsText, SITE_URL, readPage);
  writeFileSync(join(DIST_DIR, LLMS_FULL_FILE), out, 'utf8');
  console.log(
    JSON.stringify({ ok: true, pages: listedPages(llmsText, SITE_URL).length, bytes: out.length })
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
