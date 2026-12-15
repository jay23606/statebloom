import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, mergeConfig, type TestProjectInlineConfiguration } from 'vitest/config';
import rootConfig from '../../vitest.config.ts';

const here = path.dirname(fileURLToPath(import.meta.url));

// Inherits the root config's `packages/*/src/**/*.{test,spec}` include (resolved relative to this
// package) and its `.js`→`.ts` extensionAlias. DOM environments are opted in per-file: the a11y
// suites and the render-HUD suite use `// @vitest-environment jsdom`, and the components suite uses
// `// @vitest-environment happy-dom` (matching @statebloom/view's own defineView tests), so no
// global environment is set here.
//
// `setupFiles` is concatenated with the root's by `mergeConfig`, so `src/test-setup.ts` runs in
// addition to the root setup. It registers `@testing-library/jest-dom`'s matchers, which the a11y
// and render-HUD suites use (`toHaveAttribute`). `src/dom-leak-guard.test.support.ts` fails any
// test that leaves an element in `document.body`.
const base = mergeConfig(
  rootConfig,
  defineConfig({
    test: {
      setupFiles: [
        path.join(here, 'src/test-setup.ts'),
        path.join(here, 'src/dom-leak-guard.test.support.ts'),
      ],
    },
  })
);

// Files that need a DOM whose `customElements` registry no other test file has touched. A registry
// cannot un-define a tag or release a constructor, so a file that asserts what is (not) registered
// has to run in a fresh worker. `install.prefix.test.ts` asserts that importing the package
// registers nothing under the default prefix, and mounts the same constructors that every other
// file registers under `sb-`.
const FRESH_REGISTRY_FILES = ['src/install.prefix.test.ts'];

// A renamed file would silently fall back into the shared worker (and `--passWithNoTests` accepts
// an empty project), so fail here instead.
for (const file of FRESH_REGISTRY_FILES) {
  if (!existsSync(path.join(here, file))) {
    throw new Error(`FRESH_REGISTRY_FILES names ${file}, which does not exist`);
  }
}

// `extends: false` because configs merge by concatenating arrays: an inherited `include` would run
// every file in the isolated project as well.
const project = (
  test: NonNullable<TestProjectInlineConfiguration['test']>
): TestProjectInlineConfiguration => ({
  ...base,
  extends: false,
  test: { ...base.test, ...test },
});

export default mergeConfig(
  rootConfig,
  defineConfig({
    test: {
      projects: [
        // `isolate: false` reuses one worker (one module registry, one DOM) across test files, with
        // no per-file worker spawn. State a file leaves behind outlives it, so tests clean up after
        // themselves; the setup file above fails a test that leaves an element behind.
        project({
          name: 'devtools',
          isolate: false,
          exclude: [...base.test.exclude, ...FRESH_REGISTRY_FILES],
        }),
        project({
          name: 'devtools (fresh registry)',
          isolate: true,
          include: FRESH_REGISTRY_FILES,
        }),
      ],
    },
  })
);
