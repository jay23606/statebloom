// Internal environment probes shared by this package's modules. Not on any `exports` entry
// (ADR-0012): nothing here is part of the public surface.
//
// NODE_ENV is read as the bare expression `process.env.NODE_ENV`. That exact text is what bundlers
// statically replace (Vite's production build, webpack's `optimization.nodeEnv`), so a production
// browser bundle, where there is no `process` global, still resolves to `"production"`. An indirect
// form such as `globalThis.process?.env?.NODE_ENV` is never replaced, so such a bundle would see "no
// process" and take the development (throwing) paths. The read is `try`-wrapped because an
// unbundled browser or worker consumer (no-build import map) has no `process` and the bare
// identifier throws `ReferenceError`; there the probe answers `false` (no signal, development
// posture). `import.meta.env` is not used: it is a Vite concept this package does not depend on,
// and Vite folds it statically, which would make the gate unflippable in this package's own Vitest
// run. Every probe reads at call time (never cached at module load), so a test can set and restore
// `NODE_ENV` around a single call with `withNodeEnv` (`environment.test.support.ts`).
//
// `@statebloom/observe` keeps its own copy in `trace.ts`: it has no dependency on this package, and
// adding one for a few lines would change its published dependency list.

/** The host's `process.env`, or `undefined` where there is no `process` (browsers, workers). */
export function processEnv(): Record<string, string | undefined> | undefined {
  const host: { process?: { env?: Record<string, string | undefined> } } = globalThis;
  return host.process?.env;
}

/**
 * `true` only when `NODE_ENV === 'production'`. Callers use it for the repo-wide fail-loud-dev /
 * fail-soft-prod split (the host project's rules): throw in dev and test, warn and degrade in production.
 */
export function isProductionEnvironment(): boolean {
  try {
    return process.env.NODE_ENV === 'production';
  } catch {
    // Unbundled host with no `process` global (ReferenceError): no production signal.
    return processEnv()?.NODE_ENV === 'production';
  }
}

/** Whether the OS-level `prefers-reduced-motion: reduce` media query matches. `false` without a DOM. */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}
