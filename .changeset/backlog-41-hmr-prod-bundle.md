---
'@statebloom/view': patch
---

Production bundles no longer contain the `defineView` hot-reload code. The element-side steps that `installDefineViewHotReload` drives are now switched on by the same bare `process.env.NODE_ENV` check as the package's other development-only code, so a production build with esbuild or Vite drops them, and `installDefineViewHotReload()` has no effect there. Development builds, the Vite dev server with `@statebloom/vite-hmr`, and hosts with no `process` global (an unbundled import map) keep hot replacement as before.
