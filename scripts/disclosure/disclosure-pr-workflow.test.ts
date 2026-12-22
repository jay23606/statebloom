// The pull request scan (.github/workflows/disclosure-pr.yml) runs only the base commit's scripts,
// and reads both allowlists from the base checkout, never from the pull request's head: a head that
// adds an allowlist row for its own finding still fails. The commands are taken from the workflow
// as written and run against a fixture laid out as the job lays out its runner: `base/` (the
// checkout), `head/` (the head commit's files) and `head-files` (its file list).

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const WORKFLOW = resolve(HERE, '../../.github/workflows/disclosure-pr.yml');
const scratch = mkdtempSync(join(tmpdir(), 'statebloom-disclosure-pr-'));
let fixtureCount = 0;
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

/** Every `run:` command of the workflow, a folded (`>-`) block joined into one line. */
function runCommands(text: string): string[] {
  const lines = text.split('\n');
  const commands = [];
  for (const [index, line] of lines.entries()) {
    const match = /^(\s*)(?:- )?run: (.*)$/.exec(line);
    if (!match) continue;
    if (match[2] !== '>-' && match[2] !== '|') {
      commands.push(match[2]);
      continue;
    }
    const block = [];
    for (const next of lines.slice(index + 1)) {
      if (next.trim() !== '' && next.length - next.trimStart().length <= match[1].length) break;
      block.push(next.trim());
    }
    commands.push(block.join(match[2] === '>-' ? ' ' : '\n'));
  }
  return commands;
}

const commands = runCommands(readFileSync(WORKFLOW, 'utf8'));
const scriptRuns = commands.filter((command) => /\bnode\s/.test(command));
const EMAIL = ['jane.doe', 'acme.dev'].join('@');

/** A runner layout: base allowlists `baseRows`, and a head whose own allowlists accept everything. */
function runnerTemp(baseRows: { allow: string; imports: string }): string {
  fixtureCount += 1;
  const temp = join(scratch, `r${fixtureCount}`);
  const files: Record<string, string> = {
    'base/scripts/disclosure/allow.tsv': `# base\n${baseRows.allow}`,
    'base/scripts/disclosure/imports-allow.tsv': `# base\n${baseRows.imports}`,
    'head/package.json': '{ "name": "head", "private": true }\n',
    'head/docs/a.md': `Contact ${EMAIL}.\n`,
    'head/src/main.ts': "import pad from 'left-pad';\n",
    'head/scripts/disclosure/allow.tsv': 'docs/a.md\temail\tSelf-accepted by the head.\n',
    'head/scripts/disclosure/imports-allow.tsv': 'src/main.ts\tleft-pad\tSelf-accepted.\n',
  };
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(dirname(join(temp, rel)), { recursive: true });
    writeFileSync(join(temp, rel), content);
  }
  const listed = Object.keys(files)
    .filter((rel) => rel.startsWith('head/'))
    .map((rel) => rel.slice('head/'.length));
  writeFileSync(join(temp, 'head-files'), `${listed.join('\0')}\0`);
  return temp;
}

/** Runs a workflow command in `temp`, with this checkout's scripts standing in for base's. */
function runInRunner(command: string, temp: string) {
  const local = command.replaceAll('node base/scripts/disclosure/', `node "${HERE}/"`);
  return spawnSync('bash', ['-c', local], {
    cwd: temp,
    encoding: 'utf8',
    env: { ...process.env, RUNNER_TEMP: temp, FORBIDDEN_PATTERNS: 'acme-1\t/acme_secret/' },
  });
}

describe('disclosure-pr.yml', () => {
  it('runs the scan and the import check, and only scripts of the base checkout', () => {
    expect(
      scriptRuns.map((command) => /scripts\/disclosure\/([\w-]+\.mjs)/.exec(command)?.[1])
    ).toEqual(['scan-forbidden.mjs', 'check-imports.mjs']);
    for (const command of scriptRuns) {
      expect(command).toMatch(/^node base\/scripts\/disclosure\/[\w-]+\.mjs /);
      expect(command).toMatch(/--allow base\/scripts\/disclosure\/(?:allow|imports-allow)\.tsv /);
    }
  });

  it.each([0, 1])("fails command %i on a finding the head's own allowlist accepts", (index) => {
    const result = runInRunner(scriptRuns[index], runnerTemp({ allow: '', imports: '' }));
    expect(result.status, `${result.stdout}${result.stderr}`).toBe(1);
  });

  it.each([0, 1])("passes command %i on a finding the base's allowlist accepts", (index) => {
    const temp = runnerTemp({
      allow: 'docs/a.md\temail\tAccepted on main.\n',
      imports: 'src/main.ts\tleft-pad\tAccepted on main.\n',
    });
    const result = runInRunner(scriptRuns[index], temp);
    expect(result.status, `${result.stdout}${result.stderr}`).toBe(0);
  });

  it.each([0, 1])('passes command %i when the head no longer needs a base row', (index) => {
    const temp = runnerTemp({
      allow: 'docs/a.md\temail\tAccepted on main.\nREADME.md\temail\tGone in the head.\n',
      imports: 'src/main.ts\tleft-pad\tAccepted on main.\nsrc/old.ts\tx\tGone in the head.\n',
    });
    const result = runInRunner(scriptRuns[index], temp);
    expect(result.status, `${result.stdout}${result.stderr}`).toBe(0);
  });
});
