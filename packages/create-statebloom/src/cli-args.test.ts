// The command line of create-statebloom: flags are recognised instead of becoming directory names,
// a missing directory without a terminal is an error instead of a silent hang, and a next-steps `cd`
// to a path with whitespace is quoted. `run` is called in-process; the version comes from package.json.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { nextSteps, run } from './create-statebloom.mjs';

const { version } = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8')
) as { version: string };

let scratch: string;
let out: string[];
let err: string[];

beforeEach(() => {
  scratch = realpathSync(mkdtempSync(join(tmpdir(), 'sb-cli-')));
  out = [];
  err = [];
  vi.spyOn(console, 'log').mockImplementation(
    (...args: unknown[]) => void out.push(args.join(' '))
  );
  vi.spyOn(console, 'error').mockImplementation(
    (...args: unknown[]) => void err.push(args.join(' '))
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(scratch, { recursive: true, force: true });
});

/** Directories a mistaken run would have scaffolded into the working directory. */
function strayDirectories(names: readonly string[]): string[] {
  const found = names.filter((name) => existsSync(resolve(process.cwd(), name)));
  for (const name of found) rmSync(resolve(process.cwd(), name), { recursive: true, force: true });
  return found;
}

describe('create-statebloom command line', () => {
  it.each(['--help', '-h'])('%s prints the usage and exits 0 without scaffolding', async (flag) => {
    expect(await run([flag], { interactive: false })).toBe(0);
    expect(out.join('\n')).toContain('Usage: create-statebloom');
    expect(err).toEqual([]);
    expect(strayDirectories([flag])).toEqual([]);
  });

  it.each(['--version', '-v'])('%s prints the package version and exits 0', async (flag) => {
    expect(await run([flag], { interactive: false })).toBe(0);
    expect(out).toEqual([version]);
    expect(strayDirectories([flag])).toEqual([]);
  });

  it('rejects an unknown option with the usage and exit 1, scaffolding nothing', async () => {
    expect(await run(['--sb-cli-test-unknown'], { interactive: true })).toBe(1);
    expect(err.join('\n')).toContain('unknown option "--sb-cli-test-unknown"');
    expect(err.join('\n')).toContain('Usage: create-statebloom');
    expect(out).toEqual([]);
    expect(strayDirectories(['--sb-cli-test-unknown'])).toEqual([]);
  });

  it('rejects a second directory rather than ignoring it', async () => {
    expect(await run([join(scratch, 'a'), join(scratch, 'b')], { interactive: true })).toBe(1);
    expect(err.join('\n')).toContain('expected one directory');
    expect(existsSync(join(scratch, 'a'))).toBe(false);
  });

  it('scaffolds a directory named like an option after `--`', async () => {
    const target = join(scratch, '-odd');
    expect(await run(['--', target], { interactive: false })).toBe(0);
    expect(existsSync(join(target, 'package.json'))).toBe(true);
  });

  it('exits 1 with the usage, instead of waiting on a prompt, when there is no terminal and no directory', async () => {
    expect(await run([], { interactive: false })).toBe(1);
    expect(err.join('\n')).toContain('stdin is not a terminal');
    expect(err.join('\n')).toContain('Usage: create-statebloom');
    // A blank argument is no directory either.
    err.length = 0;
    expect(await run(['  '], { interactive: false })).toBe(1);
    expect(err.join('\n')).toContain('stdin is not a terminal');
  });

  it('quotes the cd target in the next steps when it contains whitespace', () => {
    expect(nextSteps('my app', 'npm/11.4.0 node/v24.4.0')).toContain('  cd "my app"');
    expect(nextSteps('../My Projects/app', undefined)).toContain('  cd "../My Projects/app"');
    expect(nextSteps('my-app', undefined)).toContain('  cd my-app');
  });

  it('prints the quoted cd line after scaffolding into a path with a space', async () => {
    const target = join(scratch, 'my app');
    expect(await run([target], { interactive: false })).toBe(0);
    expect(out.filter((line) => line.trimStart().startsWith('cd '))).toHaveLength(1);
    expect(out.find((line) => line.trimStart().startsWith('cd '))).toMatch(/^ {2}cd ".* app"$/);
  });
});
