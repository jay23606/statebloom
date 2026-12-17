#!/usr/bin/env node
// gen-markdown-mirrors.mjs
//
// Per-page Markdown source endpoints (the `markdown-source-endpoints` convention:
// specification.website/spec/agent-readiness/markdown-source-endpoints/). Every built HTML page gets
// a `.md`-suffixed sibling at a predictable URL (`/concepts.md` alongside `/concepts/`, `/index.md`
// for the home page). This script is a post-build step, in two passes over `dist/`:
//
//   1. Pages authored as Markdown. Astro renders every `src/pages/**/*.md` file to HTML (tutorial.md,
//      tokens.md, override-contract.md and api/**/*.md); the script walks every such file (generated
//      or hand-authored; there is no hardcoded list), strips Astro's own frontmatter (a `layout:`
//      pointer is an implementation detail no agent needs), replaces it with a small
//      `title`/`url`/`description` block per the spec's "include structured context" guidance, and
//      writes the source as it was written to `dist/<same path>.md`.
//   2. Every other built page, the `.astro`-authored ones (getting-started, concepts, the
//      coming-from-* pages, index and the rest). Their built `<main>` is converted to Markdown
//      (scripts/lib/html-to-markdown.mjs: tables stay tables, code blocks stay fenced) and written
//      with the same frontmatter, taken from the page's `<title>` and description. A page the first
//      pass wrote is not converted again.
//
// Both passes end the mirror with the copyright notice (scripts/lib/copyright.mjs), one line. The
// notice is not converted from the page's footer: the footer is outside `<main>`, which is all the
// conversion reads.
//
// Not mirrored: `404.html`, which is an error page, and `gallery/`, the component gallery's own app
// (copied from examples/gallery). scripts/statebloom-guards/docs-site-build-output.mjs fails the
// build when any other HTML page in `dist/` has no `.md` sibling. src/layouts/DocsLayout.astro
// names the sibling in a `<link rel="alternate" type="text/markdown">` on every page, and
// gen-llms-full.mjs reads these files to write llms-full.txt.
//
// Usage: run after `npx astro build` (needs `dist/` to already exist). See this package's
// `gen:md-mirrors` npm script and the justfile's `docs-site-build` recipe for the full order.

import { readdirSync, statSync, readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COPYRIGHT_MARKDOWN } from './lib/copyright.mjs';
import { htmlToMarkdown, pageMeta } from './lib/html-to-markdown.mjs';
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

/** Dist-relative paths (POSIX separators) that are not docs pages and get no mirror. */
const NOT_MIRRORED = (page) => page === '404.html' || page.startsWith('gallery/');

/** Every built HTML page under `dir`, as dist-relative POSIX paths, without the pages that are not mirrored. */
function collectHtmlPages(dir) {
  return readdirSync(dir, { recursive: true })
    .map((entry) => entry.split(sep).join('/'))
    .filter((page) => page.endsWith('.html') && !NOT_MIRRORED(page))
    .sort();
}

/** The route of a built page: `concepts/index.html` -> `concepts`, `index.html` -> ``. */
function routeOfHtml(page) {
  const route = page.replace(/\.html$/, '');
  if (route === 'index') return '';
  return route.endsWith('/index') ? route.slice(0, -'/index'.length) : route;
}

/** The mirror's text: a `title`/`url`/`description` block, the body, then the copyright notice. */
function mirrorText({ title, route, description, body }) {
  const lines = ['---', `title: ${yamlSingleQuote(title ?? route)}`, `url: ${yamlSingleQuote(`${SITE_URL}/${route ? `${route}/` : ''}`)}`];
  if (description) lines.push(`description: ${yamlSingleQuote(description)}`);
  lines.push('---', '');
  return `${lines.join('\n')}${body.trim()}\n\n${COPYRIGHT_MARKDOWN}\n`;
}

function writeMirror(route, text) {
  const outPath = join(DIST_DIR, `${route === '' ? 'index' : route}.md`);
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, text, 'utf8');
  return relative(DIST_DIR, outPath).split(sep).join('/');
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
const authored = [];

for (const mdFile of mdFiles) {
  const route = routeFor(mdFile);
  const { attrs, body } = splitFrontmatter(readFileSync(mdFile, 'utf8'));
  authored.push(writeMirror(route, mirrorText({ title: attrs.title, route, description: attrs.description, body })));
}

if (authored.length === 0) {
  console.error(
    'gen-markdown-mirrors: found zero .md pages under src/pages/ — nothing mirrored. This is ' +
      'almost certainly wrong (tutorial.md, tokens.md, override-contract.md, and ' +
      'api/**/*.md should already exist after `npm run gen:api` / `gen:designer-docs`).',
  );
  process.exit(1);
}

const pages = collectHtmlPages(DIST_DIR);
const converted = [];
for (const page of pages) {
  const route = routeOfHtml(page);
  if (authored.includes(`${route === '' ? 'index' : route}.md`)) continue;
  const html = readFileSync(join(DIST_DIR, page), 'utf8');
  const { title, description } = pageMeta(html);
  const body = htmlToMarkdown(html, SITE_URL, `${SITE_URL}/${route ? `${route}/` : ''}`);
  if (body === '') {
    console.error(`gen-markdown-mirrors: ${page} has no text in its <main>; its mirror would be empty.`);
    process.exit(1);
  }
  converted.push(writeMirror(route, mirrorText({ title, route, description, body })));
}

console.log(
  JSON.stringify({
    ok: true,
    mirroredCount: authored.length + converted.length,
    authored: authored.length,
    converted: converted.length,
    convertedPages: converted,
  }),
);
