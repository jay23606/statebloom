---
'@statebloom/view': patch
---

Production bundles no longer contain the `defineView` instrumentation seam: the code that builds a `DefineViewInstrumentationTarget` and the inspection helpers behind it are now switched on by the same bare `process.env.NODE_ENV` check as the package's other development-only code, so a production build with esbuild or Vite drops them, and `installDefineViewProfiler()` has no effect there. Elements no longer carry the internal `createInstrumentationTarget()` method. Development builds, the Vite dev server and hosts with no `process` global (an unbundled import map) keep the instrumentation the devtools inspector and render HUD read.
