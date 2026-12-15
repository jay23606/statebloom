#!/usr/bin/env node
// check-ui-styles-cascade.mjs
//
// Real-browser proof, in Chromium via @playwright/test, that packages/ui/styles.css's two theme
// custom-property blocks let an adopter's own `:root`/`@theme` declaration win over StateBloom's
// shipped value, regardless of cascade layer and regardless of stylesheet load order. Cascade
// layers are compared before specificity, so a selector with zeroed specificity alone still loses
// to any layered adopter rule, and layering alone is load-order-dependent against a layered
// adopter. Only `@layer theme { :where(:root), :where(:host) { ... } }` is independent of both
// load order and adopter style. This file checks four cases live (two adopter styles x two load
// orders) against both a plain unlayered selector and the generated stylesheet. The unlayered
// selector (the control form) is the negative control: it must come out ISLAND, not ADOPTER, in
// the cases the cascade says it should, which proves the assertion is a real cascade check and not
// something that would pass either way.
//
// The shipped form comes from the checked-in packages/ui/styles.css, read from disk rather than
// reconstructed, so this test fails as soon as the generator's output stops matching. The control
// form is a hand-written literal string (`:root, :host { ... }`, unlayered). It is a literal rather
// than an imported constant because a named import of a missing export resolves to `undefined` at
// runtime instead of failing to load, which would make the assertion vacuous without any error.
//
// The probe property is `--text-lg--line-height`, a token styles.css's theme block declares, so
// the test is evidence about the published artifact's real property and not only about the
// mechanism.
//
// Order is controlled with two sequential `page.addStyleTag()` calls rather than templating the
// CSS into an HTML document: styles.css's header comment contains a literal backtick
// (`` `ui-styles-drift-check` ``), which would end a JS template literal early if the file's
// raw text were interpolated into one. `addStyleTag({ content })` takes the CSS as a plain
// argument and injects each call's `<style>` in call order, which sets the cascade load order here
// (layer name position and per-layer rule order both follow document order, as when a host page
// loads two stylesheets in sequence).
//
// On-demand only (`pnpm check:ui-styles-cascade`; not run by `.github/workflows/ci.yml`), placed for
// the Actions-minutes budget like the other real-Chromium checks (`check-statebloom-island-conformance`
// etc.). Unlike those, it needs no package build, pack, or server: just @playwright/test's chromium
// launcher, page.addStyleTag() and getComputedStyle(), and it runs in under a second.
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '..');
const STYLES_CSS_PATH = join(repoRoot, 'packages/ui/styles.css');

// The plain unlayered selector used as the negative control; see the file header for why it is a
// hand-written literal. Uses the placeholder value "ISLAND" (rather than the real file's token
// value) since this form is hand-authored, not read from disk.
const TODAY_ISLAND_CSS = `
:root,
:host {
  --text-lg--line-height: ISLAND;
}
`;

const ADOPTER_VALUE = 'ADOPTER';
const ADOPTER_STYLES = {
  layered: {
    label: 'tailwind-v4 theme (@layer theme)',
    css: `@layer theme {\n  :root {\n    --text-lg--line-height: ${ADOPTER_VALUE};\n  }\n}\n`,
  },
  unlayered: {
    label: 'plain unlayered :root',
    css: `:root {\n  --text-lg--line-height: ${ADOPTER_VALUE};\n}\n`,
  },
};

const LOAD_ORDERS = ['island loaded 1st', 'adopter loaded 1st'];

// The expected winner for every case, for the two island forms under test: the plain unlayered
// selector and the generated stylesheet. The control row is not uniform: it loses only to a plain
// unlayered adopter, and only when the island loads first. Cascade layers rank an unlayered rule
// above any layered one, so a `@layer theme` adopter never beats an unlayered island in either
// order; source order decides an unlayered-vs-unlayered tie, hence the split by load order. A
// table that expected ISLAND (or ADOPTER) uniformly across the four control cases would not be
// checking the real cascade.
const EXPECTED = {
  today: {
    layered: { islandFirst: 'ISLAND', adopterFirst: 'ISLAND' },
    unlayered: { islandFirst: 'ADOPTER', adopterFirst: 'ISLAND' },
  },
  fixed: {
    layered: { islandFirst: 'ADOPTER', adopterFirst: 'ADOPTER' },
    unlayered: { islandFirst: 'ADOPTER', adopterFirst: 'ADOPTER' },
  },
};

function orderKey(order) {
  return order === 'island loaded 1st' ? 'islandFirst' : 'adopterFirst';
}

// The checked-in styles.css declares `--text-lg--line-height` with a real Tailwind value (e.g.
// `calc(1.75 / 1.125)`), while TODAY_ISLAND_CSS above uses the placeholder "ISLAND". So the
// island's value, which the computed result is compared against when the island is expected to
// win, is read out of the CSS text under test rather than assumed. The regex throws rather than
// returning undefined if styles.css stops declaring this token, so a renamed or removed token fails
// this test instead of comparing against `undefined`.
function extractDeclaredValue(css, customProperty) {
  const pattern = new RegExp(`${customProperty}:\\s*([^;]+);`);
  const match = css.match(pattern);
  if (!match) {
    throw new Error(`could not find a '${customProperty}' declaration in the given island CSS`);
  }
  return match[1].trim();
}

async function computedWinner(page, islandCss, adopterCss, order, islandValue) {
  await page.setContent('<!doctype html><html><head></head><body></body></html>');
  const first = order === 'island loaded 1st' ? islandCss : adopterCss;
  const second = order === 'island loaded 1st' ? adopterCss : islandCss;
  await page.addStyleTag({ content: first });
  await page.addStyleTag({ content: second });
  // `globalThis.` is required: this arrow function is serialized and run inside the browser, but
  // the file it lives in is a Node script, so oxlint resolves `getComputedStyle` and `document`
  // against Node.js's globals and rejects them as undefined. Reaching them off `globalThis` (which
  // is `window` in the page) avoids a scoped lint suppression.
  const value = await page.evaluate(() =>
    globalThis
      .getComputedStyle(globalThis.document.documentElement)
      .getPropertyValue('--text-lg--line-height')
      .trim()
  );
  if (value === islandValue) return 'ISLAND';
  if (value === ADOPTER_VALUE) return 'ADOPTER';
  throw new Error(`unexpected computed --text-lg--line-height: ${JSON.stringify(value)}`);
}

async function main() {
  const fixedIslandCss = readFileSync(STYLES_CSS_PATH, 'utf8');
  const islandForms = [
    { key: 'today', label: 'CONTROL (unlayered :root, :host selector)', css: TODAY_ISLAND_CSS },
    { key: 'fixed', label: 'SHIPPED (packages/ui/styles.css)', css: fixedIslandCss },
  ];

  const browser = await chromium.launch();
  const page = await browser.newPage();

  const results = [];
  let failures = 0;

  for (const form of islandForms) {
    const islandValue = extractDeclaredValue(form.css, '--text-lg--line-height');
    for (const [adopterKey, adopter] of Object.entries(ADOPTER_STYLES)) {
      for (const order of LOAD_ORDERS) {
        const expected = EXPECTED[form.key][adopterKey][orderKey(order)];
        // Sequential by design: every case reuses one page via setContent(), and Playwright calls
        // on a single page must not overlap.
        const winner = await computedWinner(page, form.css, adopter.css, order, islandValue);
        const ok = winner === expected;
        if (!ok) failures++;
        results.push({ form: form.label, adopter: adopter.label, order, winner, expected, ok });
      }
    }
  }

  await browser.close();

  for (const r of results) {
    const mark = r.ok ? 'OK' : 'FAIL';
    console.log(
      `${mark} ${r.form} | ${r.adopter} | ${r.order} => ${r.winner} (expected ${r.expected})`
    );
  }

  if (failures > 0) {
    console.error(
      `\nFAIL ${failures} of ${results.length} cascade assertions did not match the expected winner.`
    );
    process.exit(1);
  }

  console.log(
    `\nOK all ${results.length} cascade assertions matched: the adopter's value wins against the ` +
      `current packages/ui/styles.css in every load order and adopter style, and the unlayered ` +
      `selector lets ISLAND win as this test's own negative control.`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
