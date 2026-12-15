// site-url.mjs
//
// Single source of truth for the docs site's canonical origin. Consumed by:
//   - astro.config.mjs (`site:`), so @astrojs/sitemap and Astro's own `Astro.site` emit correct
//     absolute URLs (required for a sitemap; recommended for canonical <link> tags).
//   - scripts/gen-markdown-mirrors.mjs, so the per-page Markdown mirrors' `url:` frontmatter
//     agrees with what the site actually serves.
//   - scripts/lib/agent-prompt.mjs, the starter prompt on the Getting Started page.
//
// `public/llms.txt` and the shipped agent instructions (both `SKILL.md` copies, view's
// `AGENT_GUIDE.md`, the scaffold's `AGENTS.md`) are hand-curated or generated outside this
// repository, so they spell this origin out. packages/create-statebloom/src/publish-readiness.test.ts
// checks that those agent instructions name this origin and that no shipped file, site page or
// public file names another `*.pages.dev`-style or StateBloom-named origin.
//
// `statebloom-docs` is the Cloudflare Pages project the Deploy docs workflow
// (.github/workflows/deploy-docs.yml; site/README.md "Deploy") publishes to;
// `<project-name>.pages.dev` is the domain Cloudflare Pages assigns by default on first deploy.
// When a custom domain is configured, update this, rebuild the site (`pnpm run build:site`), and
// update `public/llms.txt` to match.
export const SITE_URL = 'https://statebloom-docs.pages.dev';
