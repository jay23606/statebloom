#!/usr/bin/env node
// sync-gallery.mjs
//
// Copies the built component gallery (examples/gallery/dist/) to public/gallery/, replacing what is
// there, so the Astro build ships it at /gallery/index.html and src/pages/components.astro can embed
// it. public/gallery/ is build output and git-ignored. The gallery builds with relative asset URLs,
// so the copied document works under /gallery/ unchanged.
//
// The gallery is a workspace package and site/ is not in the workspace, so this script does not
// build it: `pnpm build:site` at the repository root runs `pnpm --filter gallery... run build`
// first. Run alone (`npm run sync:gallery`), it fails when there is no build to copy.

import { cpSync, existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = path.resolve(SITE_ROOT, '..', 'examples', 'gallery', 'dist');
const TARGET = path.join(SITE_ROOT, 'public', 'gallery');

if (!existsSync(path.join(SOURCE, 'index.html'))) {
  console.error(
    `sync-gallery: ${path.join(SOURCE, 'index.html')} does not exist. Build the gallery first: ` +
      'run `pnpm --filter gallery... run build` at the repository root (pnpm build:site does it).'
  );
  process.exit(1);
}

rmSync(TARGET, { recursive: true, force: true });
cpSync(SOURCE, TARGET, { recursive: true });
console.log(`sync-gallery: copied ${SOURCE} to ${TARGET}.`);
