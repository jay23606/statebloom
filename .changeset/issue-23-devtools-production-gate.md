---
'@statebloom/devtools': minor
---

**Breaking:** `installStatebloomDevtools()` does nothing in a production build. When
`process.env.NODE_ENV` is `'production'` it logs one `console.warn`, mounts no panels, installs no
`window` hotkeys and no runtime profilers, and returns a teardown that does nothing. Migration: an
app that deliberately ships the devtools to production (a staging build, an internal tool) passes
`allowInProduction: true`. A page with no bundler and no `process` is treated as not production, as
before. Gating the import behind `import.meta.env.DEV` still keeps the package out of the bundle.
