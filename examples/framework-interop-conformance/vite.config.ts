import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// The real-browser leg's build, used only by
// `scripts/check-framework-interop-conformance.mjs`, never by the package build (which is
// `tsc`, see package.json). It bundles `browser.html` plus the shared specification, the eight host
// adapters and their frameworks into `dist-browser/`, which the check then serves to a real engine.
export default defineConfig({
  build: {
    emptyOutDir: true,
    outDir: 'dist-browser',
    rollupOptions: { input: fileURLToPath(new URL('browser.html', import.meta.url)) },
    // A conformance fixture, not a shipped bundle: readable output is worth more here than bytes,
    // and an unminified stack trace is where a failure investigation starts.
    minify: false,
  },
  // Development mode, even though this is a `vite build`, for two reasons:
  //   - React's `act` (the only supported way to drive React's update queue to quiescence, and what
  //     keeps a state update from being reported as a console error) exists only in React's
  //     development build. A production build resolves `act` to `undefined`.
  //   - Scenario 9 asserts no host/framework console warnings. Development builds are where React,
  //     Vue and Svelte emit their warnings; a production build would make that assertion vacuous.
  // This bundle is a conformance fixture served to a headless browser by
  // `scripts/check-framework-interop-conformance.mjs`. It is never published, never part of an
  // application bundle, and is not in `size-check`'s budget surface.
  mode: 'development',
  // `mode` alone is not enough: `vite build` hard-codes `process.env.NODE_ENV` to `"production"` in
  // the bundle regardless, and React's entry (`react/index.js`) branches on exactly that string to
  // choose between its production and development CJS builds. Defining it explicitly is what
  // selects the development build (the emitted bundle contains `react.development`).
  define: {
    'process.env.NODE_ENV': JSON.stringify('development'),
    // Vue's esm-bundler build warns once, at first `createApp`, when these compile-time flags are
    // not injected by the bundler. Scenario 9 asserts a clean console, so an adopter's real
    // obligation shows up here as a build-config requirement rather than as an unexplained warning.
    __VUE_OPTIONS_API__: 'true',
    __VUE_PROD_DEVTOOLS__: 'false',
    __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false',
  },
  plugins: [svelte()],
  root: fileURLToPath(new URL('.', import.meta.url)),
});
