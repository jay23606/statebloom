import { fileURLToPath } from 'node:url';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig, mergeConfig } from 'vitest/config';
import rootConfig from '../../vitest.config.ts';

// Vitest 5 does not find the root config in an ancestor directory, so the package's bare
// `vitest run` imports it explicitly. It supplies `globals`, timeouts and the `provide`d timeout
// scale.
// The cache is pinned to the package's own node_modules so a run whose root is `src/` (vitest's
// default `cacheDir` is `<root>/node_modules/.vite`) cannot leave `src/node_modules/.vite` behind.
//
// The file name decides where a test runs:
//   *.node.test.ts     Node: needs `process`, `node:*` or a production bundle.
//   *.jsdom.test.ts    Node with a simulated DOM: a test of the simulation itself.
//   *.browser.test.ts  Node, driving its own Playwright pages.
//   *.test.ts          Vitest Browser Mode, in each engine of STATEBLOOM_ENGINES.
const NODE_TESTS = ['src/**/*.{node,jsdom,browser}.test.ts'];

const ENGINES = ['chromium', 'firefox', 'webkit'] as const;
type Engine = (typeof ENGINES)[number];

/** `STATEBLOOM_ENGINES`: a comma-separated subset of the engines; all three when unset. */
function parseEngines(raw: string | undefined): Engine[] {
  if (!raw) return [...ENGINES];
  return raw.split(',').map((name) => {
    const engine = ENGINES.find((candidate) => candidate === name.trim());
    if (!engine) throw new Error(`STATEBLOOM_ENGINES: unknown engine "${name}"`);
    return engine;
  });
}

// `mergeConfig` concatenates arrays, so each project takes the root `test` options and replaces
// `include` and `exclude` instead of extending the root config.
const shared = rootConfig.test!;

export default mergeConfig(
  { ...rootConfig, test: { coverage: shared.coverage, maxWorkers: shared.maxWorkers } },
  defineConfig({
    cacheDir: fileURLToPath(new URL('./node_modules/.vite', import.meta.url)),
    test: {
      projects: [
        {
          extends: false,
          test: { ...shared, name: 'node', include: NODE_TESTS },
        },
        {
          extends: false,
          cacheDir: fileURLToPath(new URL('./node_modules/.vite-browser', import.meta.url)),
          test: {
            ...shared,
            name: 'browser',
            include: ['src/**/*.test.ts'],
            exclude: [...shared.exclude!, ...NODE_TESTS],
            browser: {
              enabled: true,
              headless: true,
              provider: playwright(),
              instances: parseEngines(process.env.STATEBLOOM_ENGINES).map((browser) => ({
                browser,
              })),
            },
          },
        },
      ],
    },
  })
);
