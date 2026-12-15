# StateBloom docs site

The public Astro docs site for StateBloom. It is a standalone project outside the pnpm workspace,
with its own `package.json` and `node_modules`, installed with plain `npm`.

## Run

```bash
cd site
npm install
npm run gen:api            # src/pages/api/<pkg>.md and src/pages/tutorial.md from the package READMEs
npm run gen:designer-docs  # src/pages/tokens.md and src/pages/override-contract.md
npx astro build            # -> dist/
npm run gen:md-mirrors     # -> dist/<slug>.md siblings (needs dist/ to exist)
npm run gen:llms-full      # -> dist/llms-full.txt: the text of every page llms.txt lists (after gen:md-mirrors)
npx astro preview          # serve dist/ locally
```

The generated pages are gitignored; never edit them by hand.

## Not in this repository's site build

The live component gallery and the generated component reference. Both are built from the host
application's web bundle, which this repository does not contain.
