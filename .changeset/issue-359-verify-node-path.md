---
'@statebloom/testing': patch
---

`statebloom-verify --browser` no longer resolves modules from `NODE_PATH`, which pnpm's bin shims
set: the app's Playwright and Vite can load only what is installed for the app. (#359)
