// scripts/lib/statebloom-prose.mjs: measure StateBloom's published prose for the tells readers
// associate with machine-written text, and judge the measurements against a per-file ceiling.
//
// What is measured, per file:
//   - em-dash density: em-dashes per 1,000 words of prose (code, tags and front matter are masked);
//   - pattern hits: a few constructions that read as boilerplate (`PATTERNS` below).
//
// How it is judged (the full rule is in the project's code-quality standards):
//   - a file listed in the baseline may not get worse than its recorded ceiling;
//   - a file absent from the baseline is held to `NEW_FILE_MAX_PER_1000` and zero pattern hits;
//   - the baseline only ratchets down (`lowerBaseline`).
//
// Pure Node stdlib, no host app imports: the standalone StateBloom repository runs this file too, so
// everything it needs is in `scripts/` next to it. Reads files only; no git, clock or network.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// A new file may carry up to this many em-dashes per 1,000 words. Measured 2026-12-04 over the 48
// files of the corpus (prose only, code and markup masked): 18 files sit at or below 2 per 1,000
// words (the four DESIGN docs, the view and ui READMEs, the authoring contract, pages with no
// dashes), 19 at or below 5, the median is 12.5, the worst is 31.2, and 15 files are above 17. 5.0
// admits every file that already reads plainly, with room for an occasional aside, and rejects the
// pages that triggered the review (the coming-from-* pages, concepts, getting-started and the
// testing and boundaries READMEs, all above 17).
export const NEW_FILE_MAX_PER_1000 = 5;

// A file shorter than this is measured as if it had this many words, so one dash in a 100-word
// README is not a density of 10.
export const MIN_WORDS = 500;

// Baseline ceilings are stored rounded up to this many decimals, so a file at its measured value
// always passes.
const DENSITY_DECIMALS = 2;

const EM_DASH = /—|&mdash;|&#8212;|&#x2014;/g;

// Constructions that read as boilerplate. Matched over prose with line breaks kept as whitespace, so
// a sentence wrapped across lines still matches; the reported line is the match's first line.
export const PATTERNS = [
  {
    rule: 'n-things-and-the-one',
    // "Three tests, and the third ...", "five pieces, and the one that ..."
    re: /\b(?:two|three|four|five|six|seven|eight|nine|ten|\d+)\s+[\p{L}'’-]+(?:\s+[\p{L}'’-]+){0,3},\s+(?:and|but)\s+the\s+(?:one|first|second|third|fourth|fifth|last|other)\b|,\s+and\s+the\s+one\s+(?:that|which|who)\b/giu,
  },
  {
    rule: 'not-x-but-y',
    // "not just X but Y", "not only X but Y"
    re: /\bnot\s+(?:just|only|merely|simply)\b[^.!?;]{0,80}?\bbut\b/giu,
  },
  {
    rule: 'is-not-x-it-is-y',
    // "is not framework-specific; it is ...", "isn't a preference here — it's ..."
    re: /\b(?:is|are|was|were)(?:\s+not|n['’]t)\b[^.!?]{0,70}?(?:—|&mdash;|;|,)\s*(?:it|they|this|that)(?:['’]s|['’]re|\s+is|\s+are)\b/giu,
  },
  {
    rule: 'filler-phrase',
    re: /\b(?:delve(?:s|d)?\s+into|tapestry|seamless(?:ly)?|game[- ]chang(?:er|ing)|cutting[- ]edge|it(?:['’]s| is) worth noting|here['’]s the (?:thing|catch|kicker)|the honest (?:answer|truth)|in today['’]s)\b/giu,
  },
];

// Replace every character of `s` except newlines with a space, so offsets and line numbers survive.
const blank = (s) => s.replaceAll(/[^\n]/g, ' ');

const maskMatches = (text, re) => text.replaceAll(re, blank);

// Blank every `<CodeBlock ... />` element of an Astro page (the docs site's code component, whose
// `code` attribute holds the code as a JavaScript expression). The element ends at the first `/>`
// outside braces, quotes and template literals, so a `/>` inside the code (a JSX or HTML tag) does
// not end it early.
function maskCodeBlocks(text) {
  const open = /<CodeBlock\b/g;
  let out = text;
  for (let match = open.exec(text); match !== null; match = open.exec(text)) {
    let depth = 0;
    let quote = null;
    let end = text.length;
    for (let i = match.index + match[0].length; i < text.length; i++) {
      const ch = text[i];
      if (quote !== null) {
        if (ch === '\\') i++;
        else if (ch === quote) quote = null;
      } else if (ch === "'" || ch === '"' || ch === '`') {
        quote = ch;
      } else if (ch === '{') {
        depth++;
      } else if (ch === '}') {
        depth--;
      } else if (depth === 0 && ch === '/' && text[i + 1] === '>') {
        end = i + 2;
        break;
      }
    }
    out = out.slice(0, match.index) + blank(text.slice(match.index, end)) + out.slice(end);
    open.lastIndex = end;
  }
  return out;
}

// The prose of `text`: code, markup, front matter and comments are blanked, line structure is kept.
export function proseOf(path, text) {
  let out = text;
  // Front matter: Markdown `---` block, Astro component script fence `---`.
  out = out.replace(/^---\n[\s\S]*?\n---(?=\n|$)/, blank);
  if (path.endsWith('.astro')) {
    out = maskMatches(out, /<script\b[\s\S]*?<\/script>/g);
    out = maskMatches(out, /<style\b[\s\S]*?<\/style>/g);
    out = maskMatches(out, /<pre\b[\s\S]*?<\/pre>/g);
    out = maskCodeBlocks(out);
  } else {
    // Fenced code blocks, line by line (an unclosed fence runs to the end of the file).
    let fence = null;
    out = out
      .split('\n')
      .map((line) => {
        const m = /^\s*(```+|~~~+)/.exec(line);
        if (fence === null) {
          if (m) {
            fence = m[1][0];
            return blank(line);
          }
          return line;
        }
        if (m && m[1][0] === fence) fence = null;
        return blank(line);
      })
      .join('\n');
    out = maskMatches(out, /`[^`\n]*`/g);
  }
  out = maskMatches(out, /<!--[\s\S]*?-->/g);
  out = maskMatches(out, /<\/?[A-Za-z][^>]*>/g);
  // Markdown link and image targets.
  out = maskMatches(out, /\]\([^)\n]*\)/g);
  return out;
}

const lineOf = (text, index) => {
  let line = 1;
  for (let i = text.indexOf('\n'); i !== -1 && i < index; i = text.indexOf('\n', i + 1)) line++;
  return line;
};

const countWords = (prose) => {
  let n = 0;
  for (const token of prose.split(/\s+/)) if (/[\p{L}\p{N}]/u.test(token)) n++;
  return n;
};

// The em-dashes per 1,000 words, with `MIN_WORDS` as the floor for the denominator.
export const densityOf = (emDashes, words) => (emDashes * 1000) / Math.max(words, MIN_WORDS);

const ceilDensity = (d) => {
  const f = 10 ** DENSITY_DECIMALS;
  return Math.ceil(d * f - 1e-9) / f;
};

// Measure one file. `dashLines` lists the line of every em-dash, `hits` every pattern match.
export function measure(path, text) {
  const prose = proseOf(path, text);
  const dashLines = [];
  for (const m of prose.matchAll(EM_DASH)) dashLines.push(lineOf(prose, m.index));
  const hits = [];
  for (const { rule, re } of PATTERNS) {
    for (const m of prose.matchAll(re)) {
      hits.push({ rule, line: lineOf(prose, m.index), text: m[0].replaceAll(/\s+/g, ' ') });
    }
  }
  hits.sort((a, b) => a.line - b.line);
  const words = countWords(prose);
  return {
    path,
    words,
    emDashes: dashLines.length,
    per1000: densityOf(dashLines.length, words),
    dashLines,
    hits,
  };
}

// --- corpus ----------------------------------------------------------------------------------------

const readLines = (file) =>
  readFileSync(file, 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '' && !l.startsWith('#'));

// Pages under site/src/pages/ that a build generates from other docs (listed in site/.gitignore).
// They carry no prose of their own; the source document is in the corpus.
function generatedPages(root) {
  const ignore = join(root, 'site/.gitignore');
  if (!existsSync(ignore)) return new Set();
  return new Set(
    readLines(ignore)
      .map((l) => /^src\/pages\/([^/]+)$/.exec(l)?.[1])
      .filter((n) => n !== undefined)
  );
}

// The published prose, keyed by the path it has in the StateBloom repository, valued by the file to
// read. Two layouts give the same keys: the monorepo (`scripts/statebloom-export/` exists and names
// what is exported) and the exported repository (the paths are already the published ones).
// Package CHANGELOGs, generated files and examples are not prose this check owns.
export function corpusOf(root) {
  const files = new Map();
  const add = (key, abs) => {
    if (existsSync(abs)) files.set(key, abs);
  };
  const exportDir = join(root, 'scripts/statebloom-export');
  const monorepo = existsSync(join(exportDir, 'docs-export.txt'));

  const packageDirs = monorepo
    ? readLines(join(exportDir, 'allowlist.txt'))
        .map((l) => /^packages\/([^/]+)\/$/.exec(l)?.[1])
        .filter((n) => n !== undefined)
    : existsSync(join(root, 'packages'))
      ? readdirSync(join(root, 'packages'))
      : [];
  for (const name of packageDirs.toSorted()) {
    for (const file of ['README.md', 'DESIGN.md']) {
      add(`packages/${name}/${file}`, join(root, 'packages', name, file));
    }
  }

  const pages = join(root, 'site/src/pages');
  if (existsSync(pages)) {
    const generated = generatedPages(root);
    for (const name of readdirSync(pages).toSorted()) {
      if (/\.(?:astro|md)$/.test(name) && !generated.has(name)) {
        add(`site/src/pages/${name}`, join(pages, name));
      }
    }
  }

  if (monorepo) {
    for (const line of readLines(join(exportDir, 'docs-export.txt'))) {
      const m = /^(\S+)\s*=>\s*(\S+)$/.exec(line);
      if (m) add(m[2], join(root, m[1]));
    }
    for (const file of ['README.md', 'CONTRIBUTING.md', 'site/README.md']) {
      add(file, join(exportDir, 'root', file));
    }
  } else {
    for (const dir of ['guides', 'adrs']) {
      if (!existsSync(join(root, dir))) continue;
      for (const name of readdirSync(join(root, dir)).toSorted()) {
        if (name.endsWith('.md')) add(`${dir}/${name}`, join(root, dir, name));
      }
    }
    for (const file of ['README.md', 'CONTRIBUTING.md', 'site/README.md']) {
      add(file, join(root, file));
    }
  }
  return new Map([...files].toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

/** @param {(abs: string, key: string) => string} [read] reads a corpus file, given its path and published key */
export function measureCorpus(root, read = (abs, _key) => readFileSync(abs, 'utf8')) {
  return [...corpusOf(root)].map(([key, abs]) => measure(key, read(abs, key)));
}

// --- baseline --------------------------------------------------------------------------------------

export const ceilingOf = (m) => ({
  emDashes: m.emDashes,
  per1000: ceilDensity(m.per1000),
  patterns: m.hits.length,
});

export const baselineFrom = (measurements) => ({
  files: Object.fromEntries(measurements.map((m) => [m.path, ceilingOf(m)])),
});

// A baseline that only ever gets lower: every entry keeps the smaller of its ceiling and the file's
// current measurement, an entry whose file is gone is dropped, and a file that has no entry is not
// added. A measurement above a ceiling never raises it.
export function lowerBaseline(baseline, measurements) {
  const byPath = new Map(measurements.map((m) => [m.path, m]));
  const files = {};
  for (const [path, ceiling] of Object.entries(baseline.files)) {
    const m = byPath.get(path);
    if (m === undefined) continue;
    const now = ceilingOf(m);
    files[path] = {
      emDashes: Math.min(ceiling.emDashes, now.emDashes),
      per1000: Math.min(ceiling.per1000, now.per1000),
      patterns: Math.min(ceiling.patterns, now.patterns),
    };
  }
  return { files };
}

// The violations of `measurements` against `baseline`. A listed file is worse than its ceiling when
// it has more pattern hits, or more em-dashes AND a higher density (so growing a file in proportion,
// or trimming words around the same dashes, is not worse by itself).
export function evaluate(measurements, baseline) {
  const violations = [];
  const seen = new Set();
  for (const m of measurements) {
    seen.add(m.path);
    const ceiling = baseline.files[m.path];
    if (ceiling === undefined) {
      if (m.per1000 > NEW_FILE_MAX_PER_1000 + 1e-9) {
        violations.push({
          path: m.path,
          kind: 'em-dash-density',
          message: `new file: ${describeDensity(m)}, over the limit of ${NEW_FILE_MAX_PER_1000.toFixed(1)}`,
          lines: m.dashLines,
        });
      }
      if (m.hits.length > 0) {
        violations.push({
          path: m.path,
          kind: 'pattern',
          message: `new file: ${m.hits.length} pattern hit(s), the limit is 0`,
          hits: m.hits,
        });
      }
      continue;
    }
    if (m.emDashes > ceiling.emDashes && m.per1000 > ceiling.per1000 + 1e-9) {
      violations.push({
        path: m.path,
        kind: 'em-dash-density',
        message: `${describeDensity(m)}, ceiling ${ceiling.emDashes} em-dashes at ${ceiling.per1000.toFixed(2)} per 1,000 words`,
        lines: m.dashLines,
      });
    }
    if (m.hits.length > ceiling.patterns) {
      violations.push({
        path: m.path,
        kind: 'pattern',
        message: `${m.hits.length} pattern hit(s), ceiling ${ceiling.patterns}`,
        hits: m.hits,
      });
    }
  }
  for (const path of Object.keys(baseline.files)) {
    if (!seen.has(path)) {
      violations.push({
        path,
        kind: 'stale-baseline',
        message: 'baseline entry for a file that is not in the corpus; run --update-baseline',
      });
    }
  }
  return violations;
}

function describeDensity(m) {
  return `${m.emDashes} em-dashes in ${m.words} words (${m.per1000.toFixed(2)} per 1,000 words)`;
}

// --- reporting -------------------------------------------------------------------------------------

const clip = (s) => (s.length > 100 ? `${s.slice(0, 99)}…` : s);

// `file:line: [rule] text` lines for one measurement; every em-dash line, then every pattern hit.
export function findingLines(m, text, { dashes = true, hits = true } = {}) {
  const lines = text.split('\n');
  const out = [];
  if (dashes) {
    for (const n of new Set(m.dashLines)) {
      out.push(`${m.path}:${n}: [em-dash] ${clip(lines[n - 1]?.trim() ?? '')}`);
    }
  }
  if (hits) {
    for (const h of m.hits) out.push(`${m.path}:${h.line}: [${h.rule}] ${clip(h.text)}`);
  }
  return out;
}
