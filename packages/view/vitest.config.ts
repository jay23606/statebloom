import { fileURLToPath } from 'node:url';
import { defineConfig, mergeConfig } from 'vitest/config';
import rootConfig from '../../vitest.config.ts';

// Vitest 5 does not find the root config in an ancestor directory, so the package's bare
// `vitest run` imports it explicitly. It supplies the include/exclude, `globals`, setup file,
// timeouts and `provide`d timeout scale.
// The cache is pinned to the package's own node_modules so a run whose root is `src/` (vitest's
// default `cacheDir` is `<root>/node_modules/.vite`) cannot leave `src/node_modules/.vite` behind.
export default mergeConfig(
  rootConfig,
  defineConfig({
    cacheDir: fileURLToPath(new URL('./node_modules/.vite', import.meta.url)),
    test: {},
  })
);
