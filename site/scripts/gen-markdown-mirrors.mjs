#!/usr/bin/env node
// gen-markdown-mirrors.mjs
//
// Per-page Markdown source endpoints (the `markdown-source-endpoints` convention:
// specification.website/spec/agent-readiness/markdown-source-endpoints/). Astro renders every
// `src/pages/**/*.md` file to HTML at build time (tutorial.md, tokens.md, override-contract.md,
// and api/**/*.md); this adds the raw source at a predictable `.md`-suffixed sibling
// URL (`/tutorial.md` alongside `/tutorial/`). This script is a post-build step: it walks every
// `.md` file present under `src/pages/` (generated or hand-authored; there is no hardcoded file
// list), strips Astro's own frontmatter (a `layout:` pointer is an implementation detail no agent
// needs), replaces it with a small `title`/`url`/`description` block per the spec's "include
// structured context" guidance, and writes the result to `dist/<same path>.md` next to the HTML
// Astro built there.
//
// Scope: this only covers pages authored as Markdown. `.astro`-authored pages (getting-started,
// concepts, api-reference, the coming-from-* pages, components, theming, overrides, context,
// content-projection, index, and the other hand-authored pages) have no raw Markdown source to
// mirror. Turning Astro template syntax into a faithful Markdown document is content authoring,
// not a mechanical build step, so those pages have no mirror. This is a known gap, recorded in
// site/README.md's "What's here" table.
//
// Usage: run after `npx astro build` (needs `dist/` to already exist). See this package's
// `gen:md-mirrors` npm script and the justfile's `docs-site-build` recipe for the full order.

import { readdirSync, statSync, readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE_URL } from './lib/site-url.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SITE_ROOT = join(__dirname, '..');
const PAGES_DIR = join(SITE_ROOT, 'src', 'pages');
const DIST_DIR = join(SITE_ROOT, 'dist');

/** Recursively collect every `.md` file under `dir`. */
function collectMarkdownFiles(dir) {
  const found = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      found.push(...collectMarkdownFiles(full));
    } else if (entry.endsWith('.md')) {
      found.push(full);
    }
  }
  return found;
}

/** Minimal frontmatter split, sufficient for this repo's `key: 'value'` generated frontmatter. */
function splitFrontmatter(text) {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return { attrs: {}, body: text };
  const [, yaml, body] = match;
  const attrs = {};
  for (const line of yaml.split('\n')) {
    const kv = line.match(/^(\w+):\s*(.*)$/);
    if (!kv) continue;
    let value = kv[2].trim();
    if ((value.startsWith("'") && value.endsWith("'")) || (value.startsWith('"') && value.endsWith('"'))) {
      value = value.slice(1, -1);
    }
    attrs[kv[1]] = value;
  }
  return { attrs, body };
}

/** Astro's own routing rule for a `src/pages/**\/*.md` file: strip extension; `index` -> parent dir. */
function routeFor(mdFile) {
  const rel = relative(PAGES_DIR, mdFile).split(sep).join('/').replace(/\.md$/, '');
  if (rel === 'index') return '';
  return rel.endsWith('/index') ? rel.slice(0, -'/index'.length) : rel;
}

function yamlSingleQuote(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

if (!existsSync(DIST_DIR)) {
  console.error(`gen-markdown-mirrors: ${DIST_DIR} does not exist — run "npx astro build" first.`);
  process.exit(1);
}

const mdFiles = collectMarkdownFiles(PAGES_DIR);
const written = [];

for (const mdFile of mdFiles) {
  const route = routeFor(mdFile);
  const source = readFileSync(mdFile, 'utf8');
  const { attrs, body } = splitFrontmatter(source);

  const canonicalUrl = `${SITE_URL}/${route ? `${route}/` : ''}`;
  const frontmatterLines = ['---', `title: ${yamlSingleQuote(attrs.title ?? route)}`, `url: ${yamlSingleQuote(canonicalUrl)}`];
  if (attrs.description) {
    frontmatterLines.push(`description: ${yamlSingleQuote(attrs.description)}`);
  }
  frontmatterLines.push('---', '');
  const mirrored = `${frontmatterLines.join('\n')}${body.trimStart()}\n`;

  const outRoute = route === '' ? 'index' : route;
  const outPath = join(DIST_DIR, `${outRoute}.md`);
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, mirrored, 'utf8');
  written.push(relative(DIST_DIR, outPath));
}

if (written.length === 0) {
  console.error(
    'gen-markdown-mirrors: found zero .md pages under src/pages/ — nothing mirrored. This is ' +
      'almost certainly wrong (tutorial.md, tokens.md, override-contract.md, and ' +
      'api/**/*.md should already exist after `npm run gen:api` / `gen:designer-docs`).',
  );
  process.exit(1);
}

console.log(JSON.stringify({ ok: true, mirroredCount: written.length, mirrored: written }));
