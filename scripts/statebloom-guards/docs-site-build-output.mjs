#!/usr/bin/env node
// scripts/statebloom-guards/docs-site-build-output.mjs — the docs site's agent-readiness surface
// landed in a real build: llms.txt, llms-full.txt, _headers, the sitemap index and the per-page
// Markdown mirrors (site/scripts/gen-markdown-mirrors.mjs) are present and non-empty in site/dist/.
// So is 404.html: without it Cloudflare Pages answers an unknown path with the home page and
// status 200. So is gallery/index.html, the component gallery /components/ embeds
// (site/scripts/sync-gallery.mjs copies it from examples/gallery/dist/).
//
// Every HTML page in site/dist/ must have its Markdown mirror next to it: `concepts/index.html`
// needs `concepts.md`, `index.html` needs `index.md`. `404.html` (an error page) and `gallery/`
// (the component gallery's own app) are the exceptions, as they are in the mirror generator.
//
// The guard also checks the security headers in dist/_headers (a Content-Security-Policy with
// `default-src`, `frame-ancestors` and no `'unsafe-inline'` for scripts, `X-Content-Type-Options:
// nosniff` and a `Referrer-Policy`, all under `/*`, the CSP line under Cloudflare Pages' 2,000
// character limit) and that the policy covers the built pages: every inline script, inline style
// element and event-handler attribute in dist/**/*.html must be allowed by a `'sha256-...'` hash in
// the CSP (or, for a style element, `'unsafe-inline'`), so a page that grows an inline script cannot
// ship under a policy that blocks it.
//
// Every docs page (each built HTML file outside gallery/, which is its own app with its own skip
// link) must also keep its bypass block: the first focusable element in <body> is an `<a
// href="#main">`, and the page has a `<main id="main" tabindex="-1">` for it to land on (SC 2.4.1).
//
// Every built <pre> must be keyboard-focusable (`tabindex="0"`), so a code block that overflows
// can be scrolled from the keyboard (SC 2.1.1). The docs site's build sets it
// (site/scripts/lib/focusable-pre.mjs); this guard fails a page the build did not reach.
//
// The search index (Pagefind, `pagefind --site dist`, the last step of the site's `build` script) must
// be in dist/pagefind/: `pagefind.js`, which the header search loads, and at least one index fragment
// (`fragment/*.pf_fragment`), so a build whose index step was dropped or found no page fails here.
//
// Every gallery section has its component page: dist/components/<id>/index.html and its Markdown
// mirror dist/components/<id>.md, for each module in examples/gallery/src/sections/
// (site/scripts/gen-component-pages.mjs writes the pages).
//
// No generated API page (dist/api/**/*.md) may be longer than `MAX_API_PAGE_WORDS` words. The
// generator, site/scripts/gen-api-reference.mjs, fails first on the source it writes; this checks
// the built mirrors, so a page that grew past the limit by another route still fails.
//
// Usage: node scripts/statebloom-guards/docs-site-build-output.mjs [--root <dir>]
//   (pnpm run check:docs-site-build-output, after pnpm run build:site)
// Exit: 0 every expected file is present and non-empty and the headers cover the pages; 1 a file is
// missing or empty or a header or page violates the policy; 2 there is no site/dist/ to check
// (build the site first).
//
// The Component Reference mirror (reference.md) is expected only where its generator,
// site/scripts/gen-component-reference.mjs, is present. This repository does not ship that generator,
// so here the page is not built or expected.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { loadGallerySections } from '../../site/scripts/lib/gallery-keys.mjs';
import { isEntryPoint } from '../lib/entry-point.mjs';
import { parseOptions, rootFrom, runGuard } from './lib.mjs';

const ROOT_FILES = [
  ['llms.txt', 'dist/llms.txt'],
  ['llms-full.txt', 'dist/llms-full.txt (gen:llms-full)'],
  ['_headers', 'dist/_headers'],
  ['sitemap-index.xml', 'dist/sitemap-index.xml (@astrojs/sitemap)'],
  ['404.html', 'dist/404.html (src/pages/404.astro)'],
  ['gallery/index.html', 'dist/gallery/index.html (sync:gallery, from examples/gallery)'],
];
// Mirrors that must exist even if a page were dropped from the build: the .md-authored pages, three
// converted .astro pages and the API entry points. A page's own mirror is checked for every built
// HTML page by `mirrorProblems`; keep this list in step with site/src/pages.
const MIRROR_SLUGS = [
  'index',
  'agents',
  'concepts',
  'tutorial',
  'tokens',
  'override-contract',
  // One page or index per package and per subpath entry point; the pages an index splits into
  // depend on the exports, so they are not listed (the word-count check covers them).
  'api/view',
  'api/local-first',
  'api/boundaries',
  'api/core',
  'api/observe',
  'api/router',
  'api/ui',
  'api/testing',
  'api/devtools',
  'api/vite-hmr',
  'api/view/anchor',
  'api/view/announcer',
  'api/view/context',
  'api/view/forms',
  'api/view/latency-budget',
  'api/view/overlays',
  'api/view/signals',
  'api/view/table',
  'api/view/view',
  'api/view/virtual-list',
  'api/ui/forms',
];

/** The search index's entry script, under dist/. */
const SEARCH_ENTRY = 'pagefind/pagefind.js';

/** The longest an API page may be, in words (runs of non-whitespace characters). */
const MAX_API_PAGE_WORDS = 5000;

/** The ids of the gallery sections of `root`: one component page each. */
function sectionIds(root) {
  const gallery = join(root, 'examples/gallery');
  return existsSync(join(gallery, 'src/sections'))
    ? loadGallerySections(gallery).sections.map((section) => section.id)
    : [];
}

/** The dist-relative files a build of `root` must produce, with their labels. */
export function expectedFiles(root) {
  const slugs = existsSync(join(root, 'site/scripts/gen-component-reference.mjs'))
    ? [...MIRROR_SLUGS, 'reference']
    : MIRROR_SLUGS;
  return [
    ...ROOT_FILES,
    ...slugs.map((slug) => [`${slug}.md`, `dist/${slug}.md (Markdown mirror)`]),
    ...sectionIds(root).flatMap((id) => [
      [`components/${id}/index.html`, `dist/components/${id}/index.html (component page)`],
      [`components/${id}.md`, `dist/components/${id}.md (Markdown mirror)`],
    ]),
  ];
}

// Cloudflare Pages rejects a `_headers` line over this length.
const HEADERS_LINE_LIMIT = 2000;
const EXECUTABLE_SCRIPT_TYPES = new Set([
  'module',
  'importmap',
  'text/javascript',
  'application/javascript',
]);

/** The `Name: value` headers under the `/*` block of a Cloudflare Pages `_headers` file. */
function wildcardHeaders(text) {
  const headers = [];
  let inBlock = false;
  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      inBlock = line.trim() === '/*';
      continue;
    }
    const colon = line.indexOf(':');
    if (inBlock && colon > 0) {
      headers.push({
        name: line.slice(0, colon).trim().toLowerCase(),
        value: line.slice(colon + 1).trim(),
      });
    }
  }
  return headers;
}

/** The CSP's directives: name => source list. The first occurrence of a name wins, as in a browser. */
function parsePolicy(value) {
  const directives = new Map();
  for (const part of value.split(';')) {
    const [name, ...sources] = part.trim().split(/\s+/);
    if (name && !directives.has(name.toLowerCase())) directives.set(name.toLowerCase(), sources);
  }
  return directives;
}

/** The sources of the first of `names` the policy sets, then of `default-src`. */
function effectiveSources(policy, names) {
  for (const name of [...names, 'default-src']) if (policy.has(name)) return policy.get(name);
  return [];
}

const allowsHash = (sources, text) =>
  ['sha256', 'sha384', 'sha512'].some((algorithm) =>
    sources.includes(`'${algorithm}-${createHash(algorithm).update(text).digest('base64')}'`)
  );

function htmlFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return htmlFiles(path);
    return entry.name.endsWith('.html') ? [path] : [];
  });
}

const FOCUSABLE_TAG =
  /<(?:a|button|input|select|textarea|summary|iframe|audio|video)\b[^>]*>|<[a-z][^>]*\stabindex\s*=\s*["']?\d[^>]*>/i;

const attribute = (tag, name) =>
  new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')
    .exec(tag)
    ?.slice(1)
    .find((value) => value !== undefined);

/** The bypass-block problems of one built docs page, as messages without the page prefix. */
function bypassProblems(html) {
  const problems = [];
  const bodyAt = html.search(/<body\b[^>]*>/i);
  const body = bodyAt < 0 ? html : html.slice(bodyAt);
  const first = FOCUSABLE_TAG.exec(body)?.[0];
  if (!first || !/^<a\b/i.test(first) || attribute(first, 'href') !== '#main')
    problems.push(
      'the first focusable element in <body> is not the skip link (`<a href="#main">`).'
    );
  const main = /<main\b[^>]*>/i.exec(body)?.[0];
  if (!main || attribute(main, 'id') !== 'main' || attribute(main, 'tabindex') !== '-1')
    problems.push('there is no `<main id="main" tabindex="-1">` for the skip link to target.');
  return problems;
}

/** The <pre> elements of one built page that cannot take keyboard focus, as messages. */
function focusProblems(html) {
  const unfocusable = (html.match(/<pre\b[^>]*>/gi) ?? []).filter(
    (tag) => attribute(tag, 'tabindex') !== '0'
  ).length;
  return unfocusable === 0
    ? []
    : [
        `${unfocusable} <pre> element(s) without \`tabindex="0"\`, so their overflow cannot be scrolled from the keyboard (SC 2.1.1); site/scripts/lib/focusable-pre.mjs sets it at build time.`,
      ];
}

function markdownFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return markdownFiles(path);
    return entry.name.endsWith('.md') ? [path] : [];
  });
}

/** The Markdown mirrors under `dist/api/` longer than `MAX_API_PAGE_WORDS`, as messages. */
function apiPageLengthProblems(dist) {
  const api = join(dist, 'api');
  if (!existsSync(api)) return [];
  return markdownFiles(api).flatMap((file) => {
    const words = readFileSync(file, 'utf8').match(/\S+/g)?.length ?? 0;
    return words > MAX_API_PAGE_WORDS
      ? [
          `${file.slice(dist.length + 1)}: ${words} words; an API page is at most ${MAX_API_PAGE_WORDS} (site/scripts/gen-api-reference.mjs splits an entry point by export kind).`,
        ]
      : [];
  });
}

/** The problems of the Pagefind index under `dist`, as messages. */
function searchIndexProblems(dist) {
  const entry = join(dist, SEARCH_ENTRY);
  if (!existsSync(entry) || statSync(entry).size === 0)
    return [
      `${SEARCH_ENTRY}: missing or empty; the site's build script runs \`pagefind --site dist\` after \`astro build\` (site/package.json).`,
    ];
  const fragments = join(dist, 'pagefind/fragment');
  const count = existsSync(fragments)
    ? readdirSync(fragments).filter((name) => name.endsWith('.pf_fragment')).length
    : 0;
  return count === 0
    ? ['pagefind/fragment: no index fragment (*.pf_fragment); the search index is empty.']
    : [];
}

/** The dist-relative path of the Markdown mirror of the built HTML page `page`, or undefined for a page with none. */
function mirrorOf(page) {
  if (page === '404.html' || page.startsWith('gallery/')) return undefined;
  const route = page.replace(/\.html$/, '');
  if (route === 'index') return 'index.md';
  return `${route.endsWith('/index') ? route.slice(0, -'/index'.length) : route}.md`;
}

/** The built HTML pages under `dist` whose Markdown mirror is missing or empty, as messages. */
function mirrorProblems(dist) {
  return htmlFiles(dist).flatMap((file) => {
    const page = file
      .slice(dist.length + 1)
      .split(sep)
      .join('/');
    const mirror = mirrorOf(page);
    if (mirror === undefined) return [];
    const path = join(dist, mirror);
    if (existsSync(path) && statSync(path).size > 0) return [];
    return [
      `${page}: no Markdown mirror at ${mirror}; site/scripts/gen-markdown-mirrors.mjs writes one for every page (npm --prefix site run gen:md-mirrors).`,
    ];
  });
}

/** The problems of every built page under `dist` (focus and bypass block), as messages. */
function pageProblems(dist) {
  return htmlFiles(dist).flatMap((file) => {
    const page = file.slice(dist.length + 1);
    const html = readFileSync(file, 'utf8');
    const problems = focusProblems(html);
    if (!page.startsWith('gallery/')) problems.push(...bypassProblems(html));
    return problems.map((problem) => `${page}: ${problem}`);
  });
}

/** The policy violations in dist/_headers and the pages under `dist`, as messages. */
function headerProblems(dist) {
  const headersPath = join(dist, '_headers');
  if (!existsSync(headersPath)) return [];
  const headers = wildcardHeaders(readFileSync(headersPath, 'utf8'));
  const valueOf = (name) => headers.find((header) => header.name === name)?.value;
  const problems = [];
  if (valueOf('x-content-type-options')?.toLowerCase() !== 'nosniff')
    problems.push('_headers: `/*` has no `X-Content-Type-Options: nosniff`.');
  if (!valueOf('referrer-policy')) problems.push('_headers: `/*` has no `Referrer-Policy`.');
  const csp = valueOf('content-security-policy');
  if (csp === undefined) {
    problems.push('_headers: `/*` has no `Content-Security-Policy`.');
    return problems;
  }
  if (`  Content-Security-Policy: ${csp}`.length > HEADERS_LINE_LIMIT)
    problems.push(
      `_headers: the Content-Security-Policy line is over ${HEADERS_LINE_LIMIT} characters.`
    );
  const policy = parsePolicy(csp);
  if (!policy.has('default-src'))
    problems.push("_headers: the Content-Security-Policy has no `default-src` (use 'self').");
  if (!policy.has('frame-ancestors'))
    problems.push('_headers: the Content-Security-Policy has no `frame-ancestors`.');
  const scriptSources = effectiveSources(policy, ['script-src-elem', 'script-src']);
  if (scriptSources.includes("'unsafe-inline'") || scriptSources.includes('*'))
    problems.push(
      "_headers: the policy allows any inline or remote script ('unsafe-inline' or *)."
    );
  if (!effectiveSources(policy, ['script-src']).includes("'wasm-unsafe-eval'"))
    problems.push(
      "_headers: the policy's script-src lacks 'wasm-unsafe-eval', which the search index's WebAssembly needs."
    );
  const styleSources = effectiveSources(policy, ['style-src-elem', 'style-src']);
  const handlerSources = effectiveSources(policy, ['script-src-attr', 'script-src']);

  for (const file of htmlFiles(dist)) {
    const page = file.slice(dist.length + 1);
    const html = readFileSync(file, 'utf8');
    for (const [, attributes, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
      if (/\ssrc\s*=/i.test(attributes)) continue;
      const type = /\stype\s*=\s*["']?([^"'\s>]+)/i.exec(attributes)?.[1]?.toLowerCase();
      if (type !== undefined && !EXECUTABLE_SCRIPT_TYPES.has(type)) continue;
      if (!allowsHash(scriptSources, body))
        problems.push(
          `${page}: an inline script is not covered by the policy; make it an external file or add 'sha256-${createHash('sha256').update(body).digest('base64')}' to script-src in _headers.`
        );
    }
    for (const [, body] of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
      if (!styleSources.includes("'unsafe-inline'") && !allowsHash(styleSources, body))
        problems.push(
          `${page}: an inline <style> element is not covered by the policy; make it an external file or add 'sha256-${createHash('sha256').update(body).digest('base64')}' to style-src in _headers.`
        );
    }
    if (/<[a-z][^>]*\son[a-z]+\s*=/i.test(html) && !handlerSources.includes("'unsafe-inline'"))
      problems.push(`${page}: an event-handler attribute (on...=) is blocked by the policy.`);
  }
  return problems;
}

function main(argv) {
  const root = rootFrom(parseOptions(argv, ['root']));
  const dist = join(root, 'site/dist');
  if (!existsSync(dist)) {
    console.error(
      `docs-site-build-output: ${dist} does not exist; build the site first (pnpm run build:site).`
    );
    return 2;
  }
  let failed = 0;
  for (const [file, label] of expectedFiles(root)) {
    const path = join(dist, file);
    if (!existsSync(path)) {
      console.log(`FAIL ${label}: missing (${path})`);
      failed += 1;
    } else if (statSync(path).size === 0) {
      console.log(`FAIL ${label}: exists but is empty (${path})`);
      failed += 1;
    } else {
      console.log(`OK ${label}`);
    }
  }
  const problems = [
    ...headerProblems(dist),
    ...pageProblems(dist),
    ...searchIndexProblems(dist),
    ...mirrorProblems(dist),
    ...apiPageLengthProblems(dist),
  ];
  for (const problem of problems) console.log(`FAIL ${problem}`);
  if (failed > 0 || problems.length > 0) {
    console.log(
      `FAIL docs-site-build-output: ${failed} expected file(s) missing or empty, ${problems.length} header, inline-content, skip-link, Markdown mirror, search index or API page length problem(s).`
    );
    return 1;
  }
  console.log(
    'OK docs-site-build-output: the agent-readiness surface, the gallery and one page per gallery section are in site/dist/, the security headers cover every page, every page has its skip link, main target and Markdown mirror, the search index is in place, and no API page is over the word limit.'
  );
  return 0;
}

if (isEntryPoint(import.meta.url))
  await runGuard('docs-site-build-output', () => main(process.argv.slice(2)));
