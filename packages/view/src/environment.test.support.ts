// Test-only helper for the NODE_ENV-gated paths `environment.ts` serves. The `.test.` in the name
// keeps the compiled file out of the published package (`files`: `!dist/**/*.test.*`), and the
// name does not match Vitest's `*.test.ts` include, so it is never collected as a suite.
import { processEnv } from './environment.js';

/**
 * Run `run` with `process.env.NODE_ENV` set to `value` (`undefined` deletes it), restoring the
 * previous value afterwards even if `run` throws. A no-op wrapper where there is no `process`.
 */
export function withNodeEnv(value: string | undefined, run: () => void): void {
  const env = processEnv();
  const original = env?.NODE_ENV;
  if (env) {
    if (value === undefined) delete env.NODE_ENV;
    else env.NODE_ENV = value;
  }
  try {
    run();
  } finally {
    if (env) {
      if (original === undefined) delete env.NODE_ENV;
      else env.NODE_ENV = original;
    }
  }
}
