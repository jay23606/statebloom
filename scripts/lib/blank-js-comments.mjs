// scripts/lib/blank-js-comments.mjs
//
// Shared comment/string-aware scanner, so grep-based guards (`pnpm run check:design-tokens`) reuse
// the SAME tested logic instead of a second, subtly-different reimplementation. `blankComments` is
// the one export other checks should
// import; the CLI entry point below exists so a bash script can shell out to it per file.
//
// This is a scanner rather than a regex because the two failure modes of the naive version are both
// silent: `'http://example.test'` makes `indexOf('//')` blank the rest of a real line of code (a
// BYPASS), and a block-comment terminator inside a string makes the same happen in reverse. It
// tracks single- and double-quoted strings, template literals with nested `${}` interpolation, and
// regex literals — the last because `/['"]/` would otherwise open a bogus string state and leave
// every following comment live.

import { readFileSync } from 'node:fs';
import { isEntryPoint } from './entry-point.mjs';

/**
 * Replace every JS comment with spaces, preserving byte offsets and newlines so line numbers stay
 * exact and no second index has to be maintained. Strings are NOT blanked — only comments.
 *
 * @param {string} source
 * @returns {string}
 */
export function blankComments(source) {
  const buf = source.split('');
  const blank = (from, to) => {
    for (let k = from; k < to; k += 1) {
      if (buf[k] !== '\n') buf[k] = ' ';
    }
  };

  // Stack of lexical modes. `code` is pushed again for each `${…}` interpolation and for each
  // nested `{` inside one, so the matching `}` returns to the enclosing template rather than
  // guessing from brace depth alone.
  const modes = ['code'];
  let i = 0;

  while (i < source.length) {
    const mode = modes.at(-1);
    const ch = source[i];
    const next = source[i + 1];

    if (mode === 'code') {
      if (ch === '/' && next === '/') {
        const end = source.indexOf('\n', i);
        const stop = end === -1 ? source.length : end;
        blank(i, stop);
        i = stop;
        continue;
      }
      if (ch === '/' && next === '*') {
        const end = source.indexOf('*/', i + 2);
        const stop = end === -1 ? source.length : end + 2;
        blank(i, stop);
        i = stop;
        continue;
      }
      if (ch === '/' && startsRegexLiteral(source, i)) {
        i = skipRegexLiteral(source, i);
        continue;
      }
      if (ch === "'" || ch === '"') {
        modes.push(ch === "'" ? 'single' : 'double');
        i += 1;
        continue;
      }
      if (ch === '`') {
        modes.push('template');
        i += 1;
        continue;
      }
      if (modes.length > 1 && ch === '{') {
        modes.push('code');
        i += 1;
        continue;
      }
      if (modes.length > 1 && ch === '}') {
        modes.pop();
        i += 1;
        continue;
      }
      i += 1;
      continue;
    }

    if (mode === 'single' || mode === 'double') {
      if (ch === '\\') {
        i += 2;
        continue;
      }
      // An unterminated quote is a typo or an apostrophe the scanner mis-read; resynchronise at the
      // newline rather than swallowing the rest of the file.
      if (ch === '\n' || ch === (mode === 'single' ? "'" : '"')) {
        modes.pop();
      }
      i += 1;
      continue;
    }

    // template
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === '`') {
      modes.pop();
      i += 1;
      continue;
    }
    if (ch === '$' && next === '{') {
      modes.push('code');
      i += 2;
      continue;
    }
    i += 1;
  }

  return buf.join('');
}

function startsRegexLiteral(source, index) {
  for (let k = index - 1; k >= 0; k -= 1) {
    const ch = source[k];
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') continue;
    return !/[A-Za-z0-9_$)\]]/.test(ch);
  }
  return true;
}

/**
 * @param {string} source
 * @param {number} index index of the opening `/`
 * @returns {number} index just past the closing `/`
 */
function skipRegexLiteral(source, index) {
  let inClass = false;
  for (let k = index + 1; k < source.length; k += 1) {
    const ch = source[k];
    if (ch === '\\') {
      k += 1;
      continue;
    }
    // An unterminated regex is far likelier to be a mis-classified division; bail at the newline.
    if (ch === '\n') return k;
    if (ch === '[') inClass = true;
    else if (ch === ']') inClass = false;
    else if (ch === '/' && !inClass) return k + 1;
  }
  return source.length;
}

// CLI: `node blank-js-comments.mjs <file>` prints the blanked content of <file> to stdout;
// `node blank-js-comments.mjs -` (or no argument) reads source from stdin instead, so a caller can
// pipe in content (e.g. `git show <ref>:<path>`) that has no file on disk.
const isMain = isEntryPoint(import.meta.url);
if (isMain) {
  const arg = process.argv[2];
  const source = arg && arg !== '-' ? readFileSync(arg, 'utf8') : readFileSync(0, 'utf8');
  process.stdout.write(blankComments(source));
}
