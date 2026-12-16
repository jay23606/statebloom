// Internal environment probe for this package. Not on any `exports` entry.
//
// NODE_ENV is read as the bare expression `process.env.NODE_ENV`. That exact text is what bundlers
// statically replace (Vite's production build, webpack's `optimization.nodeEnv`), so a production
// browser bundle, where there is no `process` global, still resolves to `"production"`. The read is
// `try`-wrapped because an unbundled browser consumer (no-build import map) has no `process` and the
// bare identifier throws `ReferenceError`; there the probe answers `false` (no signal, development
// posture). It reads at call time, never at module load.
//
// `@statebloom/view` keeps the same check in its internal `environment.ts` and `@statebloom/observe`
// in `trace.ts`; neither exports it, and this package keeps its own copy rather than add a public
// export to either.

/** `true` only when `NODE_ENV === 'production'`. */
export function isProductionEnvironment(): boolean {
  try {
    return process.env.NODE_ENV === 'production';
  } catch {
    // Unbundled host with no `process` global (ReferenceError): no production signal.
    const host: { process?: { env?: Record<string, string | undefined> } } = globalThis;
    return host.process?.env?.NODE_ENV === 'production';
  }
}
