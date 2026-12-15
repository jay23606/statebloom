#!/usr/bin/env node
// scripts/statebloom-guards/layout-animations.mjs — StateBloom animates composited and paint
// properties only (opacity, transform, filter, stroke-dashoffset); see packages/view/DESIGN.md.
// Animating a layout property (width, height, top, left, right, bottom, margin, padding) re-runs
// layout on every frame instead of compositing a layer.
//
// Usage: node scripts/statebloom-guards/layout-animations.mjs [--root <dir>]   (pnpm run check:layout-animations)
// Exit: 0 clean; 1 a violation; 2 the guard could not run (no source files found).
//
// Scans packages/ui and packages/view: their .css files (except packages/ui/styles.css, which is
// generated from the sources scanned here) and their .ts/.tsx sources (not tests). It flags:
//   1. a CSS `transition:` / `transition-property:` declaration naming a layout property;
//   2. a CSS `@keyframes` block that sets one;
//   3. a Tailwind `transition-[<layout property>]` utility in a .ts/.tsx file.
// `min-`/`max-` sizes are not flagged, and neither is `transition-all`, which cannot be told apart
// statically from a safe use (documented as discouraged, not blocked).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isEntryPoint } from '../lib/entry-point.mjs';
import { isTestFile, lineOf, listFiles, parseOptions, rootFrom, runGuard } from './lib.mjs';

const ROOTS = ['packages/ui', 'packages/view'];
const GENERATED = new Set(['packages/ui/styles.css']);
const LAYOUT_PROP = /(?<!min-)(?<!max-)\b(?:width|height|top|left|right|bottom|margin|padding)\b/;

/**
 * Each `transition`/`transition-property` declaration, at a line start or after `{`/`;`, up to the
 * `;` or `}` that ends it (a declaration may span lines).
 */
function cssTransitions(source) {
  const hits = [];
  for (const m of source.matchAll(/(?:^|[{;])\s*(transition(?:-property)?\s*:[^;}]*)/gm)) {
    const decl = m[1];
    if (LAYOUT_PROP.test(decl)) {
      hits.push({
        line: lineOf(source, m.index + m[0].indexOf(decl)),
        snippet: decl.replaceAll(/\s+/g, ' ').trim(),
      });
    }
  }
  return hits;
}

/** Each balanced `@keyframes name { … }` block, found by brace depth. */
function cssKeyframes(source) {
  const hits = [];
  for (const m of source.matchAll(/@keyframes\s+[\w-]+/g)) {
    let depth = 0;
    let opened = false;
    let i = m.index;
    for (; i < source.length; i += 1) {
      if (source[i] === '{') {
        depth += 1;
        opened = true;
      } else if (source[i] === '}') {
        depth -= 1;
        if (opened && depth === 0) break;
      }
    }
    const body = source.slice(m.index, i + 1);
    if (LAYOUT_PROP.test(body.slice(m[0].length))) {
      hits.push({ line: lineOf(source, m.index), snippet: body.replaceAll(/\s+/g, ' ').trim() });
    }
  }
  return hits;
}

/** Each Tailwind arbitrary transition utility naming a layout property. */
function tailwindTransitions(source) {
  const hits = [];
  for (const m of source.matchAll(/\btransition-\[[a-zA-Z0-9,_-]+\]/g)) {
    if (LAYOUT_PROP.test(m[0])) hits.push({ line: lineOf(source, m.index), snippet: m[0] });
  }
  return hits;
}

/** Findings for one file: `{ line, snippet }`. */
export function findViolations(rel, source) {
  if (rel.endsWith('.css')) return [...cssTransitions(source), ...cssKeyframes(source)];
  return tailwindTransitions(source);
}

function main(argv) {
  const root = rootFrom(parseOptions(argv, ['root']));
  const files = listFiles(
    root,
    ROOTS,
    (rel) =>
      !GENERATED.has(rel) && (rel.endsWith('.css') || (/\.tsx?$/.test(rel) && !isTestFile(rel)))
  );
  if (files.length === 0) {
    console.error(
      `layout-animations: no .css/.ts files under ${ROOTS.join(', ')}; refusing to report green.`
    );
    return 2;
  }
  let count = 0;
  for (const rel of files) {
    for (const hit of findViolations(rel, readFileSync(join(root, rel), 'utf8'))) {
      console.log(
        `FAIL layout-triggering animation in ${rel}:${hit.line}\n     ${hit.snippet.slice(0, 200)}`
      );
      count += 1;
    }
  }
  if (count > 0) {
    console.log(`FAIL layout-animations: ${count} layout-triggering animation(s).`);
    console.log(
      'Only animate composited/paint properties: opacity, transform, filter, stroke-dashoffset.'
    );
    return 1;
  }
  console.log(`OK layout-animations: no layout-triggering animation in ${files.length} file(s).`);
  return 0;
}

if (isEntryPoint(import.meta.url))
  await runGuard('layout-animations', () => main(process.argv.slice(2)));
