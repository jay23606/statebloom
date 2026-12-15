import { describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isEntryPoint } from './create-statebloom.mjs';

// process.argv[1] is a raw filesystem path; import.meta.url is a percent-encoded
// file:// URL. A hand-built `file://${argv1}` comparison silently never matches when the
// path needs encoding (spaces, `#`, non-ASCII) or is a Windows drive path — main() would then
// never run, and the CLI would exit 0 having scaffolded nothing.
const SPACED = '/home/me/My Projects/app/bin/create-statebloom.mjs';

describe('isEntryPoint', () => {
  it('documents the bug: a hand-built file:// URL does not match import.meta.url for a spaced path', () => {
    expect(`file://${SPACED}`).not.toBe(pathToFileURL(SPACED).href);
  });

  it('is true when argv[1] is the entry point, even for a path needing percent-encoding', () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'sb entry #é ')));
    try {
      const spaced = join(dir, 'create-statebloom.mjs');
      writeFileSync(spaced, '');
      //
      expect(isEntryPoint(pathToFileURL(spaced).href, spaced)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('is false when import.meta.url does not match argv[1]', () => {
    expect(
      isEntryPoint('file:///some/other/module.mjs', '/home/me/app/bin/create-statebloom.mjs')
    ).toBe(false);
  });

  it('is false when argv[1] is undefined', () => {
    expect(isEntryPoint('file:///home/me/app/bin/create-statebloom.mjs', undefined)).toBe(false);
  });

  it('is true when argv[1] is a symlink to the module (npm .bin launch)', () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'sb-entry-')));
    try {
      const real = join(dir, 'pkg', 'bin', 'cli.mjs');
      mkdirSync(join(dir, 'pkg', 'bin'), { recursive: true });
      writeFileSync(real, '');
      mkdirSync(join(dir, '.bin'));
      const link = join(dir, '.bin', 'cli');
      symlinkSync(real, link);
      //
      expect(isEntryPoint(pathToFileURL(real).href, link)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('is false, without throwing, when argv[1] does not exist', () => {
    //
    expect(isEntryPoint('file:///nope/cli.mjs', '/nonexistent/dir/cli.mjs')).toBe(false);
  });
});
