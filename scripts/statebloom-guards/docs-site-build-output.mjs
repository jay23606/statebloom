#!/usr/bin/env node
// scripts/statebloom-guards/docs-site-build-output.mjs — the docs site's agent-readiness surface
// landed in a real build: llms.txt, llms-full.txt, _headers, the sitemap index and the per-page
// Markdown mirrors (site/scripts/gen-markdown-mirrors.mjs) are present and non-empty in site/dist/.
// So is 404.html: without it Cloudflare Pages answers an unknown path with the home page and
// status 200. So is gallery/index.html, the component gallery /components/ embeds
// (site/scripts/sync-gallery.mjs copies it from examples/gallery/dist/).
//
// Usage: node scripts/statebloom-guards/docs-site-build-output.mjs [--root <dir>]
//   (pnpm run check:docs-site-build-output, after pnpm run build:site)
// Exit: 0 every expected file is present and non-empty; 1 one is missing or empty; 2 there is no
// site/dist/ to check (build the site first).
//
// The Component Reference mirror (reference.md) is expected only where its generator,
// site/scripts/gen-component-reference.mjs, is present: it reads a host application's UI layer, so a
// checkout without that generator does not build the page.

import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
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
// The .md-authored pages; keep in step with site/src/pages and gen-markdown-mirrors.mjs.
const MIRROR_SLUGS = [
  'tutorial',
  'tokens',
  'override-contract',
  'api/local-first',
  'api/boundaries',
  'api/view',
  'api/view/forms',
  'api/view/latency-budget',
  'api/view/overlays',
  'api/view/signals',
];

/** The dist-relative files a build of `root` must produce, with their labels. */
export function expectedFiles(root) {
  const slugs = existsSync(join(root, 'site/scripts/gen-component-reference.mjs'))
    ? [...MIRROR_SLUGS, 'reference']
    : MIRROR_SLUGS;
  return [
    ...ROOT_FILES,
    ...slugs.map((slug) => [`${slug}.md`, `dist/${slug}.md (Markdown mirror)`]),
  ];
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
  if (failed > 0) {
    console.log(`FAIL docs-site-build-output: ${failed} expected file(s) missing or empty.`);
    return 1;
  }
  console.log(
    'OK docs-site-build-output: the agent-readiness surface and the gallery are in site/dist/.'
  );
  return 0;
}

if (isEntryPoint(import.meta.url))
  await runGuard('docs-site-build-output', () => main(process.argv.slice(2)));
