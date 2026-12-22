#!/usr/bin/env node
// scripts/disclosure/scan-forbidden.mjs — fail when a tracked text file holds something this public
// repository must not disclose: a local home or volume path, a personal email address, a link or
// reference to an issue or pull request in another repository, or a match for one of the
// maintainers' private rules.
//
// Usage: node scripts/disclosure/scan-forbidden.mjs [--public-only] [--files <list>] [--allow <tsv>] [--allow-stale] <dir>
//   (pnpm run check:disclosure runs it with --public-only on the repository root)
//   --public-only  apply the built-in rules alone; without it FORBIDDEN_PATTERNS must be set
//   --files        the files to scan, one per line or NUL-separated (`git ls-tree -r -z --name-only`);
//                  by default `git ls-files` when <dir> is a work tree, else a walk of <dir>
//   --allow        the allowlist (default: <dir>/scripts/disclosure/allow.tsv; absent means empty).
//                  The pull request scan passes the base commit's file, so a pull request cannot
//                  accept its own finding.
//   --allow-stale  a row with no finding is reported but does not fail: the pull request scan
//                  judges the base's rows against the head, which may have removed the text
// Exit: 0 clean; 1 findings or a stale allowlist row; 2 bad usage or configuration.
//
// Output: one `path:line: [rule-id] text` line per finding, the line trimmed to 140 characters. A
// rule's pattern is never printed, so a private rule stays private in a public CI log.
//
// FORBIDDEN_PATTERNS holds one rule per line, `<id><TAB>/<regex>/<flags>`; blank lines and lines
// starting with `#` are ignored. A malformed line exits 2 naming its line number only. The rules
// live in the repository secret of that name, never in the repository. Binary files (a NUL byte in
// the first 8000 bytes, git's own test) are skipped.

import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { isEntryPoint } from '../lib/entry-point.mjs';
import { runGuard, UsageError } from '../statebloom-guards/lib.mjs';
import { applyAllowlist, listFiles, readAllowlist } from './lib.mjs';

const USAGE =
  'usage: scan-forbidden.mjs [--public-only] [--files <list>] [--allow <tsv>] [--allow-stale] <dir> (exit 0 clean, 1 findings, 2 usage)';
export const ALLOW_FILE = 'scripts/disclosure/allow.tsv';
const MAX_TEXT = 140;
const RULE_ID = /^[\w.-]+$/;

/** The built-in rules: [id, pattern]. Each pattern is tested against one line at a time. */
export const PUBLIC_RULES = [
  // A home or volume directory on a contributor's machine; `/home/me` is the documented stand-in.
  [
    'local-path',
    /\/(?:Users|Volumes|home)\/(?!me(?![\w.-]))[\w.-]+|\b[A-Za-z]:\\Users\\(?!me(?![\w.-]))[\w.-]+/,
  ],
  // An address outside the reserved example domains. `git@host` is the SSH transport user, not a
  // person, so it is left alone.
  [
    'email',
    /(?<![\w.+-])(?!git@)[\w.+-]+@(?!example\.(?:com|test|org)\b)[\w-]+(?:\.[\w-]+)*\.(?:com|net|org|io|dev|app|co|me|ai|sh|so|xyz|info|edu|gov|eu|uk|de|fr|ca|au|us|nl|se|ch|jp|in|br|email|local|internal|test)\b/i,
  ],
  // An issue, pull request or discussion in any repository but this one, as a link or as `owner/repo#N`.
  [
    'foreign-issue',
    /\bgithub\.com\/(?!statebloom\/statebloom\/)[\w.-]+\/[\w.-]+\/(?:issues|pull|discussions)\/\d+|(?<![\w./@-])(?!statebloom\/statebloom#)[A-Za-z0-9][\w.-]*\/[\w.-]+#\d+\b/i,
  ],
].map(([id, pattern]) => ({ id, pattern }));

/** A configuration error: exit 2 with the message alone. */
class ConfigError extends UsageError {}

/**
 * Parses FORBIDDEN_PATTERNS. Throws a ConfigError naming the first malformed line's number, and
 * nothing of its content: a line that does not have the shape, a pattern that does not compile, an
 * id that repeats or names a built-in rule.
 * @param {string} text
 * @returns {{ id: string, pattern: RegExp }[]}
 */
export function parsePrivateRules(text) {
  const rules = [];
  const ids = new Set(PUBLIC_RULES.map((rule) => rule.id));
  const lines = text.split('\n');
  for (const [index, raw] of lines.entries()) {
    const line = raw.replace(/\r$/, '');
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue;
    const malformed = new ConfigError(
      `FORBIDDEN_PATTERNS line ${index + 1} is malformed (expected <id><TAB>/<regex>/<flags>, a unique id of letters, digits, '.', '_' or '-')`
    );
    const match = /^([^\t]+)\t\/(.+)\/([a-z]*)$/.exec(line);
    if (!match || !RULE_ID.test(match[1]) || ids.has(match[1])) throw malformed;
    let pattern;
    try {
      // Every line is tested on its own, so a stateful `g` or `y` flag is dropped.
      pattern = new RegExp(match[2], match[3].replaceAll(/[gy]/g, ''));
    } catch {
      throw malformed;
    }
    ids.add(match[1]);
    rules.push({ id: match[1], pattern });
  }
  if (rules.length === 0) throw new ConfigError('FORBIDDEN_PATTERNS defines no rule');
  return rules;
}

const trimmed = (line) => {
  const text = line.trim();
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT - 1)}…` : text;
};

/**
 * Every rule a text breaks, line by line.
 * @param {string} path
 * @param {string} text
 * @param {{ id: string, pattern: RegExp }[]} rules
 * @returns {{ path: string, line: number, key: string, text: string }[]}
 */
export function scanText(path, text, rules) {
  const findings = [];
  for (const [index, line] of text.split('\n').entries()) {
    for (const rule of rules) {
      if (rule.pattern.test(line)) {
        findings.push({ path, line: index + 1, key: rule.id, text: trimmed(line) });
      }
    }
  }
  return findings;
}

/** git's binary test: a NUL byte in the first 8000 bytes. */
const isBinary = (buffer) => buffer.subarray(0, 8000).includes(0);

/**
 * Scans `root`. Returns the exit status; findings go to stdout, everything else to stderr.
 * @param {string[]} argv
 * @param {NodeJS.ProcessEnv} env
 */
export function main(argv, env = process.env) {
  const { values, positionals } = parseCliArgs(
    {
      'public-only': { type: 'boolean' },
      files: { type: 'string' },
      allow: { type: 'string' },
      'allow-stale': { type: 'boolean' },
    },
    { argv, allowPositionals: true, maxPositionals: 1, errorClass: UsageError }
  );
  if (positionals.length !== 1) throw new UsageError(USAGE);
  const root = resolve(positionals[0]);

  const publicOnly = values['public-only'] === true;
  let rules = PUBLIC_RULES;
  if (!publicOnly) {
    const text = env.FORBIDDEN_PATTERNS ?? '';
    if (text.trim() === '') {
      throw new ConfigError(
        'FORBIDDEN_PATTERNS is not set; CI reads it from the repository secret. Run with --public-only to apply the built-in rules alone.'
      );
    }
    rules = [...PUBLIC_RULES, ...parsePrivateRules(text)];
  }

  const allow = readAllowlist(root, values.allow, ALLOW_FILE, 'rule id', RULE_ID);
  const activeIds = new Set(rules.map((rule) => rule.id));
  // With --public-only a row for a private rule cannot be judged either way.
  const judged = allow.rows.filter((row) => activeIds.has(row.key));

  const files = listFiles(root, values.files);
  let scanned = 0;
  const findings = [];
  for (const path of files) {
    const buffer = readFileSync(join(root, path));
    if (isBinary(buffer)) continue;
    scanned += 1;
    findings.push(...scanText(path, buffer.toString('utf8'), rules));
  }
  if (scanned === 0) throw new UsageError(`no text file to scan under ${root}`);

  const { reported, stale: unmatched, accepted } = applyAllowlist(judged, findings);
  for (const f of reported) console.log(`${f.path}:${f.line}: [${f.key}] ${f.text}`);
  const staleFails = values['allow-stale'] !== true;
  const stale = staleFails ? unmatched : [];
  for (const row of unmatched) {
    const message = `${allow.name}:${row.line}: [stale-allow] ${row.path} [${row.key}] has no finding`;
    if (staleFails) console.log(`${message}; delete the row`);
    else console.error(`${message} in this tree (not an error with --allow-stale)`);
  }
  for (const { row, count } of accepted) {
    console.error(`allowed: ${row.path} [${row.key}] ${count} line(s): ${row.reason}`);
  }

  const mode = publicOnly ? 'built-in rules only' : `${rules.length} rules`;
  if (reported.length > 0 || stale.length > 0) {
    console.error(
      `scan-forbidden: ${reported.length} finding(s), ${stale.length} stale allowlist row(s) in ${scanned} files (${mode}). ` +
        `Remove the text, or add a row to ${ALLOW_FILE} (path, rule id, reason) when it is meant to be public.`
    );
    return 1;
  }
  console.error(`scan-forbidden: ${scanned} files clean (${mode})`);
  return 0;
}

if (isEntryPoint(import.meta.url)) {
  await runGuard('scan-forbidden', () => main(process.argv.slice(2)));
}
