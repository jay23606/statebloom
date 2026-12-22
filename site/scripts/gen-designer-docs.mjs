#!/usr/bin/env node
// gen-designer-docs.mjs
//
// Renders the site's two designer-facing docs pages framed by src/pages/theming.astro and
// src/pages/overrides.astro: src/pages/tokens.md (the full token grammar) and
// src/pages/override-contract.md (the override contract + the data-* state contract). This is a
// build-time step, following gen-api-reference.mjs (see site/README.md, "How the API reference is generated"): copy the real
// contributor doc verbatim, rewrite only its relative links so they do not 404 on the site, inject
// frontmatter, and never re-transcribe or paraphrase the prose by hand. The output is generated
// (gitignored), never committed, so there is no separate artifact that can drift from
// guides/design_system_tokens.md, guides/design_system_authoring.md, or
// adrs/0008-headless-state-exposure-styling-contract.md; re-running this script on
// every build is the drift guard.
//
// Two documents, two shapes:
//
//   1. tokens.md: design_system_tokens.md, minus the blocks it marks `<!-- site:omit -->`. Those
//      describe the application `@statebloom/ui` was extracted from, or how this repository checks and
//      demonstrates its tokens, so they are not for a designer reading the site; the guide keeps them,
//      each under a note that says who it is for (lib/omit-blocks.mjs).
//   2. override-contract.md: two sources concatenated, because "the override contract" is not a
//      standalone doc. design_system_authoring.md's "One call-form" (§3, which contains the "The
//      override contract" subsection) and "One state idiom" (§4) sections are extracted verbatim by
//      heading boundary (no paraphrase: a byte-identical slice, like `?raw`-importing a whole file,
//      only sliced at markdown `## ` headings instead of file boundaries), then ADR-0008 (the
//      `data-*` contract's own decision record, including its explicit Radix-equivalence framing) is
//      appended whole below it.
//
// Not copied here: the shadcn→StateBloom axis-mapping table. That table is short, hand-composed
// factual content (not multi-paragraph prose at risk of drift the way the three docs above are),
// and this repository builds no page that holds it.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { omitSiteBlocks } from './lib/omit-blocks.mjs';
import { sourceLink } from './lib/public-repo.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(SITE_ROOT, '..');
const PAGES_DIR = path.join(SITE_ROOT, 'src', 'pages');

const TOKENS_SRC = 'guides/design_system_tokens.md';
const AUTHORING_SRC = 'guides/design_system_authoring.md';
const ADR_SRC = 'adrs/0008-headless-state-exposure-styling-contract.md';

function fail(message) {
  console.error(`\nFAIL ${message}\n`);
  process.exit(1);
}

function readRepoFile(repoRelativePath) {
  const abs = path.join(REPO_ROOT, repoRelativePath);
  if (!existsSync(abs)) fail(`Source doc not found: ${abs}`);
  return readFileSync(abs, 'utf8');
}

/**
 * Rewrite a doc's relative markdown links so nothing 404s once copied onto the site. Mirrors
 * gen-api-reference.mjs's `rewriteRelativeLinks`, with two extra in-site special cases: a link to
 * design_system_tokens.md is redirected to this site's own generated `/tokens/` page, and a link to
 * design_system_authoring.md is redirected to `/override-contract/`. Both keep the reader on-site
 * instead of sending them to GitHub for a doc this site already renders.
 */
function rewriteRelativeLinks(markdown, baseDir) {
  return markdown.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (whole, text, url) => {
    if (/^https?:\/\//.test(url) || url.startsWith('#') || url.startsWith('/')) return whole;
    const [pathPart, hash] = url.split('#');
    const hashSuffix = hash ? `#${hash}` : '';
    const resolved = path.posix.normalize(path.posix.join(baseDir, pathPart)).replace(/\/$/, '');

    if (resolved === TOKENS_SRC) return `[${text}](/tokens/${hashSuffix})`;
    if (resolved === AUTHORING_SRC) return `[${text}](/override-contract/${hashSuffix})`;

    return sourceLink(text, resolved, { suffix: hashSuffix });
  });
}

function extractTitle(markdown, sourcePath) {
  const match = markdown.match(/^#\s+(.+)$/m);
  if (!match) fail(`${sourcePath} has no top-level "# " heading to derive a title from`);
  return match[1].replace(/`/g, '').trim();
}

/** Byte-identical slice of `markdown` from the line matching `startRe` up to (not including) the
 * next line matching `stopRe` (or end of doc if `stopRe` never matches again). Used to pull "One
 * call-form" (§3) + "One state idiom" (§4) out of design_system_authoring.md without paraphrasing:
 * this is a boundary cut, not a rewrite, so the extracted text is still the doc's own words. */
function sliceBetweenHeadings(markdown, startRe, stopRe) {
  const lines = markdown.split('\n');
  const startIdx = lines.findIndex((l) => startRe.test(l));
  if (startIdx === -1) fail(`sliceBetweenHeadings: start heading not found (${startRe})`);
  let endIdx = lines.length;
  for (let i = startIdx + 1; i < lines.length; i += 1) {
    if (stopRe.test(lines[i])) {
      endIdx = i;
      break;
    }
  }
  return lines.slice(startIdx, endIdx).join('\n').trimEnd();
}

// `source` is the repo-relative file the page is built from; the page's "Edit this page" link goes
// there (src/layouts/MarkdownDocsLayout.astro).
function frontmatter(title, description, source) {
  const safeTitle = title.replace(/'/g, "''");
  const safeDescription = description.replace(/'/g, "''");
  return ['---', 'layout: ../layouts/MarkdownDocsLayout.astro', `title: '${safeTitle}'`, `description: '${safeDescription}'`, `source: '${source}'`, '---'].join('\n');
}

// ── tokens.md ────────────────────────────────────────────────────────────────

function generateTokensPage() {
  const raw = readRepoFile(TOKENS_SRC);
  const rewritten = rewriteRelativeLinks(omitSiteBlocks(raw, TOKENS_SRC), 'guides');
  const title = extractTitle(raw, TOKENS_SRC);

  const content = [
    frontmatter(title, 'The token grammar of @statebloom/ui (colors, typography, layers, elevation, forced colors) behind every StateBloom primitive, generated from guides/design_system_tokens.md.', TOKENS_SRC),
    '',
    `> Generated by \`site/scripts/gen-designer-docs.mjs\` from ${sourceLink(`\`${TOKENS_SRC}\``, TOKENS_SRC)} — do not edit this file directly, it is gitignored output. Sections of the guide that describe the originating application or this repository's own checks are left out. See [Token swatches](/token-swatches/) for every colour in every theme, and [Theming & Tokens](/theming/) for the theme switcher and light/dark framing around this reference.`,
    '',
    rewritten.trimEnd(),
    '',
  ].join('\n');

  mkdirSync(PAGES_DIR, { recursive: true });
  const outPath = path.join(PAGES_DIR, 'tokens.md');
  writeFileSync(outPath, content, 'utf8');
  return { outPath, title };
}

// ── override-contract.md ────────────────────────────────────────────────────

function generateOverrideContractPage() {
  const authoringRaw = readRepoFile(AUTHORING_SRC);
  const authoringSlice = sliceBetweenHeadings(authoringRaw, /^## 3\./, /^## 5\./);
  const authoringRewritten = rewriteRelativeLinks(authoringSlice, 'guides');

  const adrRaw = readRepoFile(ADR_SRC);
  // Demote the ADR's own top-level "# ADR-0008: ..." heading to "## " so it nests under this page's
  // single H1 instead of introducing a second H1. A formatting adjustment only; no prose changes.
  const adrDemoted = adrRaw.replace(/^# /, '## ');
  const adrRewritten = rewriteRelativeLinks(adrDemoted, 'adrs');

  const title = 'Overriding & Extending Styles — the Override Contract';
  const description =
    'The class-passthrough / tailwind-merge override contract and the data-* state contract (ADR-0008), generated verbatim from design_system_authoring.md §3–4 and the ADR itself.';

  const content = [
    frontmatter(title, description, AUTHORING_SRC),
    '',
    `> Generated by \`site/scripts/gen-designer-docs.mjs\` from ${sourceLink(`\`${AUTHORING_SRC}\``, AUTHORING_SRC)} §3–§4 and ${sourceLink(`\`${ADR_SRC}\``, ADR_SRC)} — do not edit this file directly, it is gitignored output.`,
    '',
    '# Overriding & Extending Styles',
    '',
    'Every StateBloom primitive is built to be bent at the call site before it is forked, and forked',
    'before it is fought with `!important`. The two mechanisms below — the `class` override contract',
    'and the `data-*` state-styling contract — are both enforced by tests, not just documented by',
    'prose: `override-contract.node.test.ts` asserts the tailwind-merge conflict resolution,',
    '`override-cascade.browser.test.ts` asserts that an unlayered adopter rule beats the island',
    "stylesheet's layered utilities in either load order, and every primitive carries its own",
    '`*.a11y.test.ts` asserting the `data-*` attributes it emits.',
    '',
    authoringRewritten,
    '',
    '---',
    '',
    adrRewritten.trimEnd(),
    '',
  ].join('\n');

  mkdirSync(PAGES_DIR, { recursive: true });
  const outPath = path.join(PAGES_DIR, 'override-contract.md');
  writeFileSync(outPath, content, 'utf8');
  return { outPath, title };
}

// ── Main ──────────────────────────────────────────────────────────────────

const tokens = generateTokensPage();
console.log(`OK Generated ${path.relative(SITE_ROOT, tokens.outPath)}  ("${tokens.title}")`);

const overrides = generateOverrideContractPage();
console.log(`OK Generated ${path.relative(SITE_ROOT, overrides.outPath)}  ("${overrides.title}")`);
