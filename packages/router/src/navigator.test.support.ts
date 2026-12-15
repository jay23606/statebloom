// Test-only helper: a history navigator that is disposed when the test ends, pass or fail.
// `createHistoryNavigator()` keeps a `popstate` listener on `window` until `dispose()`, and the
// package runs with `isolate: false`, so one worker and one happy-dom window serve every test file.
// A navigator left alive by one file would answer (and run its subscribers) on the next file's
// `popstate`. The `.test.` in the name keeps the compiled file out of the published package.
import { onTestFinished } from 'vitest';
import { createHistoryNavigator, type RouterNavigator } from './navigator.js';

/** `createHistoryNavigator()`, disposed after the running test. Call it inside a test or hook. */
export function createTestHistoryNavigator(): RouterNavigator {
  const nav = createHistoryNavigator();
  onTestFinished(() => nav.dispose());
  return nav;
}
