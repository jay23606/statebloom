#!/usr/bin/env node
// scripts/statebloom-guards/aria-invalid-styling.mjs — `aria-invalid` is an accessibility-tree
// channel only, never a styling hook (adrs/0008-headless-state-exposure-styling-contract.md).
// Validity is reflected through `ElementInternals.ariaInvalid`, which writes no DOM attribute, so a
// style keyed on `aria-invalid` silently stops matching while the element still announces correctly.
// Consumer-declared validity is styled off the bare-presence `data-invalid` attribute.
//
// Usage: node scripts/statebloom-guards/aria-invalid-styling.mjs [--root <dir>]   (pnpm run check:aria-invalid-styling)
// Exit: 0 clean; 1 a violation; 2 the guard could not run (no files found).
//
// Flags, in packages/ui (its TypeScript, `tokens.css`, `variants.css`, the generated `styles.css` and
// `themes/`) and packages/view/src (tests excluded), in every file type:
//   the Tailwind arbitrary variant   `aria-[invalid…`          (`aria-[invalid=true]:border-…`)
//   the attribute selector           `[aria-invalid…`          (`[&[aria-invalid=true]]:…`,
//                                    `has-[[aria-invalid]]:…`, `.f[aria-invalid] { … }`)
// CSS is scanned with its block comments removed. In TypeScript a line that starts a comment (`//`,
// `/*`, or a `*` followed by a space or `/`, a JSDoc line) is skipped; a `*[aria-invalid]` rule is
// not a comment.
// The `aria-invalid` attribute itself is not flagged: it is the accessibility channel and stays.
// A clean run reports how many `data-invalid` styling seams it saw, so green carries evidence.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isEntryPoint } from '../lib/entry-point.mjs';
import { isTestFile, listFiles, parseOptions, rootFrom, runGuard } from './lib.mjs';

const ROOTS = ['packages/ui', 'packages/view/src'];
// A comment line in TypeScript. A bare `*` followed by anything else is the universal selector.
const COMMENT_LINE = /^\s*(?:\/\/|\*(?:\s|\/|$)|\/\*)/;
const STYLING_PATTERN = /aria-\[invalid|\[aria-invalid/;
const DESCRIPTION =
  'styling keyed on aria-invalid (an aria-[invalid…] variant or an [aria-invalid…] selector)';

/** `css` with every `/* … *\/` block comment blanked out, newlines kept so line numbers hold. */
function blankBlockComments(css) {
  return css.replaceAll(/\/\*[\s\S]*?\*\//g, (comment) => comment.replaceAll(/[^\n]/g, ' '));
}

/** `{ findings: { line, text, description }[], seams }` for one file. */
export function scanFile(rel, source) {
  const css = rel.endsWith('.css');
  const findings = [];
  const lines = (css ? blankBlockComments(source) : source).split('\n');
  lines.forEach((text, i) => {
    if (STYLING_PATTERN.test(text) && (css || !COMMENT_LINE.test(text))) {
      findings.push({ line: i + 1, text: text.trim().slice(0, 160), description: DESCRIPTION });
    }
  });
  const seams = source.match(/data-\[invalid|\[data-invalid/g)?.length ?? 0;
  return { findings, seams };
}

function main(argv) {
  const root = rootFrom(parseOptions(argv, ['root']));
  const files = listFiles(root, ROOTS, (rel) => /\.(?:tsx?|css)$/.test(rel) && !isTestFile(rel));
  if (files.length === 0) {
    console.error(
      `aria-invalid-styling: no .ts/.tsx/.css files under ${ROOTS.join(', ')}; refusing to report green.`
    );
    return 2;
  }
  let errors = 0;
  let seams = 0;
  for (const rel of files) {
    const result = scanFile(rel, readFileSync(join(root, rel), 'utf8'));
    seams += result.seams;
    for (const f of result.findings) {
      console.log(`FAIL ${rel}:${f.line}: ${f.description}\n     ${f.text}`);
      errors += 1;
    }
  }
  console.log(
    `Scanned ${files.length} file(s); found ${seams} data-invalid styling seam reference(s).`
  );
  if (errors > 0) {
    console.log(`FAIL aria-invalid-styling: ${errors} use(s) of aria-invalid as a styling hook.`);
    console.log(
      "Style validity off data-invalid: emit element.toggleAttribute('data-invalid', invalid),"
    );
    console.log(
      'style [data-invalid] { … } or data-[invalid]:border-destructive. Keep emitting aria-invalid too.'
    );
    return 1;
  }
  console.log(
    'OK aria-invalid-styling: aria-invalid is a11y-only; validity styling goes through data-invalid.'
  );
  return 0;
}

if (isEntryPoint(import.meta.url))
  await runGuard('aria-invalid-styling', () => main(process.argv.slice(2)));
