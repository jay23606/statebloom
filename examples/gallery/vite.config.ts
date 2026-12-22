import { defineConfig } from 'vite';

// `pnpm --filter gallery run build` writes the page to dist/. A relative `base` makes every asset URL
// in dist/index.html relative to the document, so the same build works at the root of a static
// server and under /gallery/ on the docs site (site/scripts/sync-gallery.mjs copies it there).
// Tests run under Vitest (vitest.config.ts), not here.
export default defineConfig({
  base: './',
  // The first versions with `:dir()`, which @statebloom/ui's right-to-left utilities use. For an
  // older target (Vite's default names Chrome 111) the minifier rewrites `:dir(rtl)` into a `:lang()`
  // list, so `<html dir="rtl">` in any other language would mirror nothing.
  build: { cssTarget: ['chrome120', 'edge120', 'firefox121', 'safari16.4'] },
});
