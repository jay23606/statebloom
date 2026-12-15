import { defineConfig } from 'vitest/config';

// Minimal, standalone config with no dependency on the monorepo's root vitest.config.ts: this tree
// is copied verbatim into every scaffolded project, so it cannot reach into repo internals.
// `hello-counter.test.ts` opts into `happy-dom` per-file (`// @vitest-environment happy-dom`),
// matching @statebloom/view's own hello-view.test.ts convention; `todo-store.test.ts` needs no DOM, so
// the default environment below stays 'node'.
//
// `globals: true` is required. `hello-counter.test.ts` calls `registerAutoCleanup()` from
// @statebloom/testing, which looks up a global `afterEach` at call time and throws without one, so
// the scaffold's test suite does not run at all if this is missing. It is set here rather than
// importing `afterEach` from vitest and calling `afterEach(cleanup)` by hand in the test because:
//   1. It is the first fix `registerAutoCleanup`'s own error message names, so the shipped code and
//      the shipped error agree with each other.
//   2. This template demonstrates the recommended pattern to adopters, and `registerAutoCleanup()`
//      is that pattern. A scaffold that hand-rolled the teardown it showcases would teach the
//      wrong thing.
//   3. It matches the monorepo's root vitest.config.ts, so a developer moving between a scaffolded
//      project and this repository sees one convention.
//
// The monorepo's root config also sets `globals`, so running these tests in-repo does not catch
// its absence here. The `test` step in scripts/create-statebloom-smoke.mjs runs this template's
// suite standalone and does.
export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['src/**/*.test.ts'],
  },
});
