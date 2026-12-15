import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import rootConfig, { scaledTimeout } from '../../vitest.config.ts';

// `pnpm run test:guards`: the guards' negative controls. The root config's `include` covers package
// sources only, so this config narrows it to this directory. Each case starts the guard as a
// process (lit-analyzer and @tailwindcss/cli among them), hence the longer deadline.
export default defineConfig({
  ...rootConfig,
  root: resolve(dirname(fileURLToPath(import.meta.url)), '../..'),
  test: {
    ...rootConfig.test,
    include: ['scripts/statebloom-guards/**/*.test.ts', 'site/scripts/**/*.test.mjs'],
    testTimeout: scaledTimeout(60_000),
  },
});
