// Vitest setup file (see `vitest.config.ts`): fails the test that leaves an element in
// `document.body`. The package runs with `isolate: false`, so one document serves every DOM test
// file of a worker. A devtools element that stays connected keeps its `window` keydown listener, its
// store subscription and its poll timer, and answers hotkeys and store changes in later files; this
// names the guilty test instead. Remove what a test mounts in `afterEach`, which runs even when the
// test fails.
import { beforeEach } from 'vitest';

beforeEach(({ onTestFinished }) => {
  if (typeof document === 'undefined') return;
  // Registered before the test body, so it runs after every `afterEach` hook and cleanup the test
  // registered.
  onTestFinished(() => {
    const leaked = document.body.childElementCount;
    if (leaked === 0) return;
    document.body.replaceChildren();
    throw new Error(
      `${leaked} element(s) still in document.body after the test: remove what the test mounts ` +
        'in afterEach, so it also runs when the test fails'
    );
  });
});
