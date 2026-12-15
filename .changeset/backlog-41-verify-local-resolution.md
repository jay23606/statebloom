---
'@statebloom/testing': patch
---

`statebloom-verify` finds the app's tools, the DOM environment (`happy-dom` or `jsdom`) and the
`--browser` rung's Playwright and Vite only in the `node_modules` directories from the app's
directory up to the filesystem root. A tool the app did not install is no longer picked up from
`NODE_PATH` or a global folder, so the verdict no longer depends on the machine. A tool hoisted to a
workspace root is found.
