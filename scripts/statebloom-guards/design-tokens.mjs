#!/usr/bin/env node
// scripts/statebloom-guards/design-tokens.mjs — design-token rules for the published StateBloom
// layer (packages/ui/src, packages/view/src). Rationale: guides/design_system_tokens.md, "Enforcement
// policy", and guides/design_system_authoring.md §2.
//
// Usage: node scripts/statebloom-guards/design-tokens.mjs [--root <dir>]   (pnpm run check:design-tokens)
// Exit: 0 clean; 1 a violation; 2 the guard could not run (no source files found).
//
// Five rules, applied to real code only: comments are blanked first, so prose that names a banned
// utility is not a finding.
//   design-token-palette-color      raw Tailwind palette colours (bg-red-50); use a semantic token utility.
//   design-token-class-const        BTN_*/CARD_*/BADGE_* class-string constants; use the shared primitives.
//   design-token-inline-svg         inline <svg> markup; use the icon registry (icon('Name')). The registry
//                                   (packages/view/src/icon.ts), the data-driven sparkline
//                                   (packages/ui/src/sparkline.ts) and test files are exempt by role.
//   design-token-z-index            z-<n> / z-[<n>] outside the named layer scale (z-base … z-dev).
//   design-token-logical-properties ml-/mr-/pl-/pr- in the packages/ui primitives; use ms-/me-/ps-/pe-.
//
// The whole tree is scanned on every run. The published layer carries none of these patterns, so no
// file is grandfathered: a file that has one is a finding, whenever it was introduced.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { blankComments } from '../lib/blank-js-comments.mjs';
import { isEntryPoint } from '../lib/entry-point.mjs';
import { isTestFile, lineOf, listFiles, parseOptions, rootFrom, runGuard } from './lib.mjs';

const UI_SRC = 'packages/ui/src';
const VIEW_SRC = 'packages/view/src';
const SVG_EXEMPT = new Set([`${VIEW_SRC}/icon.ts`, `${UI_SRC}/sparkline.ts`]);

export const RULES = [
  {
    id: 'design-token-palette-color',
    regex:
      /\b(?:bg|text|border|ring|outline|decoration|divide|fill|stroke)-(?:red|blue|green|yellow|purple|pink|indigo|gray|slate|zinc|neutral|stone|orange|amber|lime|emerald|teal|cyan|sky|violet|fuchsia|rose)-[0-9]+\b/g,
    applies: () => true,
    detail:
      'raw Tailwind palette-color utility; use a semantic token utility (bg-success-soft, text-destructive-soft-text, ...) or the bg-[color:var(--token)] form',
  },
  {
    id: 'design-token-class-const',
    regex: /(?:^|[^A-Za-z0-9_])(?:export\s+)?const\s+(?:BTN|CARD|BADGE)_[A-Za-z0-9_]+\s*=/gm,
    applies: () => true,
    detail:
      'BTN_*/CARD_*/BADGE_* class constant; an ad-hoc primitive substitute, use the shared primitives',
  },
  {
    id: 'design-token-inline-svg',
    regex: /<svg(?:[\s>/]|$)/gm,
    applies: (rel) => !SVG_EXEMPT.has(rel) && !isTestFile(rel),
    detail:
      "inline <svg> markup; use the icon registry via icon('Name') instead of hand-rolled SVG",
  },
  {
    id: 'design-token-z-index',
    regex: /\bz-(?:\[[0-9]+\]|[0-9]+)/g,
    applies: () => true,
    detail:
      'raw z-index utility outside the layer scale; use z-base/z-raised/z-sticky/z-overlay/z-toast/z-dev',
  },
  {
    id: 'design-token-logical-properties',
    regex: /\b(?:ml|mr|pl|pr)-(?:\[[^\]]+\]|[0-9]+(?:\.[0-9]+)?|px|auto)/g,
    applies: (rel) => rel.startsWith(`${UI_SRC}/`),
    detail:
      'physical margin/padding utility in a ui primitive; use the logical equivalent (ms-*/me-*/ps-*/pe-*)',
  },
];

/** Findings for one file's source text: `{ id, line, match }`, in rule order. */
export function findViolations(rel, source) {
  const code = blankComments(source);
  const hits = [];
  for (const rule of RULES) {
    if (!rule.applies(rel)) continue;
    for (const m of code.matchAll(rule.regex)) {
      hits.push({
        id: rule.id,
        line: lineOf(code, m.index),
        match: m[0].trim(),
        detail: rule.detail,
      });
    }
  }
  return hits;
}

function main(argv) {
  const root = rootFrom(parseOptions(argv, ['root']));
  const files = listFiles(root, [UI_SRC, VIEW_SRC], (rel) => /\.tsx?$/.test(rel));
  if (files.length === 0) {
    console.error(
      `design-tokens: no .ts/.tsx files under ${UI_SRC} or ${VIEW_SRC}; refusing to report green.`
    );
    return 2;
  }
  let count = 0;
  for (const rel of files) {
    for (const hit of findViolations(rel, readFileSync(join(root, rel), 'utf8'))) {
      console.log(`FAIL [${hit.id}] ${rel}:${hit.line}: ${hit.detail}: ${hit.match}`);
      count += 1;
    }
  }
  if (count > 0) {
    console.log(
      `FAIL design-tokens: ${count} violation(s) in ${files.length} file(s). See guides/design_system_tokens.md.`
    );
    return 1;
  }
  console.log(`OK design-tokens: ${files.length} file(s) satisfy the design-token rules.`);
  return 0;
}

if (isEntryPoint(import.meta.url))
  await runGuard('design-tokens', () => main(process.argv.slice(2)));
