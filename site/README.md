# StateBloom docs site

The public Astro docs site for StateBloom. It is a standalone project outside the pnpm workspace,
with its own `package.json` and `node_modules`, installed with plain `npm`.

## Run

`pnpm build:site` at the repository root builds the gallery, installs the site's dependencies when
they are missing and runs the site steps below. By hand:

```bash
pnpm --filter gallery... run build   # at the repository root: the component gallery -> examples/gallery/dist/
cd site
npm install
npm run sync:gallery       # copy examples/gallery/dist/ to public/gallery/ (fails if the gallery is not built)
npm run gen:api            # src/pages/api/** (the API reference) and src/pages/tutorial.md; see CONTRIBUTING.md, "The API reference"
npm run gen:designer-docs  # src/pages/tokens.md and src/pages/override-contract.md
npx astro build            # -> dist/
npm run gen:md-mirrors     # -> dist/<slug>.md siblings (needs dist/ to exist)
npm run gen:llms-full      # -> dist/llms-full.txt: the text of every page llms.txt lists (after gen:md-mirrors)
npx astro preview          # serve dist/ locally
```

The generated pages and `public/gallery/` are gitignored; never edit them by hand.

## Component gallery

`/components/` (`src/pages/components.astro`) embeds the component gallery in an iframe, with a
theme switcher that reloads the iframe with `?theme=<id>`. The gallery is the workspace package
`examples/gallery`; `scripts/sync-gallery.mjs` copies its build to `public/gallery/`, which Astro
ships as `gallery/index.html`. The iframe points at `/gallery/`, the address the host serves that file
from without a redirect. The page is at `/components/` because `/gallery/` is taken by the copied
files.

## Security headers

`public/_headers` sends a Content-Security-Policy, `X-Content-Type-Options: nosniff` and a
`Referrer-Policy` on every response, and `frame-ancestors 'self'` so only this site frames
`/gallery/`. The policy has no `'unsafe-inline'` for scripts, so a page script is a bundled
`<script>` (Astro writes it to `/_astro/`) and not `<script is:inline>`; `astro.config.mjs` stops
Astro inlining small scripts and stylesheets for the same reason. A script that must stay inline needs
its `'sha256-...'` in the `script-src` of `_headers`. `check:docs-site-build-output` fails when a built
page has an inline script, `<style>` element or event-handler attribute the policy does not cover, and
prints the hash to add. The policy was checked against the built files only, not in a browser against
a deployed copy.

## Deploy

The site is served by the Cloudflare Pages project `statebloom-docs` at
`https://docs.statebloom.dev`. The Deploy docs workflow (`.github/workflows/deploy-docs.yml`) runs
on every push to `main` and on a manual dispatch; it builds the site as CI does and uploads
`dist/`. `CONTRIBUTING.md`, "Deploying the docs", lists what it needs.

## Not in this repository's site build

The generated component reference. It is built from the host application's web bundle, which this
repository does not contain.
