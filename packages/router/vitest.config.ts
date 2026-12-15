import { fileURLToPath } from 'node:url';
import { defineConfig, mergeConfig } from 'vitest/config';
import rootConfig from '../../vitest.config.ts';

// Vitest 5 does not search ancestor directories for a config, so a bare `vitest run` here (the
// package's `test` script, turbo) imports the root config explicitly, as the examples do. Without
// it the run picks up `dist/**` copies of every test and loses the root setup file, `exclude` and
// timeout scale. The root config is passed via --config.
//
// `isolate: false` reuses one worker (and one happy-dom window) across test files, with no
// per-file worker spawn. That makes `window` state outlive a file, so the setup file below fails any
// test that leaves a `popstate` listener behind, and the navigator tests dispose what they create.
export default mergeConfig(
  rootConfig,
  defineConfig({
    test: {
      isolate: false,
      setupFiles: [
        fileURLToPath(new URL('./src/navigator.leak-guard.test.support.ts', import.meta.url)),
      ],
    },
  })
);
