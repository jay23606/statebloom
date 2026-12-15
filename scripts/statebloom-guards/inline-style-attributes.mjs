#!/usr/bin/env node
// scripts/statebloom-guards/inline-style-attributes.mjs — `@statebloom/view`, `@statebloom/ui` and
// `@statebloom/devtools` work under `Content-Security-Policy: style-src 'self'`. That policy blocks a
// `style` attribute, whether parsed from markup or written with `setAttribute`, unless the page also
// allows `style-src-attr 'unsafe-inline'`. A blocked attribute fails silently: the element renders
// unstyled while its ARIA state still reports the value. CSSOM writes (`element.style.setProperty`,
// `element.style.left = …`) are allowed, so styles go through them: the `styleProperties` directive in
// a template, or direct CSSOM writes on an element the code already holds.
//
// Usage: node scripts/statebloom-guards/inline-style-attributes.mjs [--root <dir>]   (pnpm run check:inline-style-attributes)
// Exit: 0 clean; 1 a violation; 2 the guard could not run (no source files found).
//
// Flags, in packages/view/src, packages/ui/src and packages/devtools/src (tests excluded, comment
// lines skipped):
//   1. a `style=` attribute in markup, static (`style="…"`) or bound (`style=${…}`);
//   2. a lit `.style=${…}` property binding, which writes a whole declaration string;
//   3. `setAttribute('style', …)`.
// Markup attributes are matched without spaces around `=`: the formatter writes a TypeScript
// assignment as `style = …`, so a variable named `style` is never flagged.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isEntryPoint } from '../lib/entry-point.mjs';
import { isTestFile, listFiles, parseOptions, rootFrom, runGuard } from './lib.mjs';

const ROOTS = ['packages/view/src', 'packages/ui/src', 'packages/devtools/src'];
const COMMENT_LINE = /^\s*(?:\/\/|\*|\/\*)/;
const RULES = [
  { pattern: /(?:^|[\s<])style=["'`$]/, description: '`style` attribute in markup' },
  { pattern: /(?:^|\s)\.style=/, description: '`.style` property binding' },
  { pattern: /\bsetAttribute\(\s*["'`]style["'`]/, description: "`setAttribute('style', …)`" },
];

/** Findings for one file: `{ line, text, description }`. */
export function findViolations(source) {
  const findings = [];
  source.split('\n').forEach((text, i) => {
    if (COMMENT_LINE.test(text)) return;
    for (const { pattern, description } of RULES) {
      if (pattern.test(text)) {
        findings.push({ line: i + 1, text: text.trim().slice(0, 160), description });
      }
    }
  });
  return findings;
}

function main(argv) {
  const root = rootFrom(parseOptions(argv, ['root']));
  const files = listFiles(root, ROOTS, (rel) => /\.[cm]?[jt]sx?$/.test(rel) && !isTestFile(rel));
  if (files.length === 0) {
    console.error(
      `inline-style-attributes: no source files under ${ROOTS.join(', ')}; refusing to report green.`
    );
    return 2;
  }
  let errors = 0;
  for (const rel of files) {
    for (const f of findViolations(readFileSync(join(root, rel), 'utf8'))) {
      console.log(`FAIL ${rel}:${f.line}: ${f.description}\n     ${f.text}`);
      errors += 1;
    }
  }
  if (errors > 0) {
    console.log(`FAIL inline-style-attributes: ${errors} inline style attribute write(s).`);
    console.log(
      "A strict CSP (style-src 'self') blocks them. Write styles through the CSSOM instead:"
    );
    console.log(
      "<div ${styleProperties({ width: '40%' })}> in a template, or element.style.setProperty(…)."
    );
    return 1;
  }
  console.log(
    `OK inline-style-attributes: no style attribute writes in ${files.length} source file(s).`
  );
  return 0;
}

if (isEntryPoint(import.meta.url))
  await runGuard('inline-style-attributes', () => main(process.argv.slice(2)));
