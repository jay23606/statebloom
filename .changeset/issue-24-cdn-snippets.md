---
'create-statebloom': patch
'@statebloom/ui': patch
---

`create-statebloom`'s `pnpm-workspace.yaml` now sets a 7-day `minimumReleaseAge` in strict mode, so a
pnpm install of the scaffold refuses versions published less than 7 days ago; the `@statebloom/*`
packages are exempt so the first install after a release still works. The scaffold's `no-build.html`
and README, and the `@statebloom/ui` README, now state that the esm.sh import map and stylesheet
links are for prototyping: the page runs whatever the CDN serves, with no `integrity` check, and a
production page installs the packages and bundles or self-hosts them (#24).
