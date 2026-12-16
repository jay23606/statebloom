import { defineConfig } from 'vite';

// `pnpm --filter gallery run build` writes the page to dist/. A relative `base` makes every asset URL
// in dist/index.html relative to the document, so the same build works at the root of a static
// server and under /gallery/ on the docs site (site/scripts/sync-gallery.mjs copies it there).
// Tests run under Vitest (vitest.config.ts), not here.
export default defineConfig({
  base: './',
});
