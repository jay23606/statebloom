import { afterAll, describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  DEFAULT_PROJECT_NAME,
  isNonEmptyDirectory,
  rewritePackageJsonName,
  sanitizeProjectName,
} from './sanitize.js';

describe('sanitizeProjectName', () => {
  it('lowercases and hyphenates whitespace', () => {
    expect(sanitizeProjectName('My Cool App')).toBe('my-cool-app');
  });

  it('replaces invalid characters with hyphens', () => {
    expect(sanitizeProjectName('Hello!!/World??')).toBe('hello-world');
  });

  it('collapses repeated hyphens produced by adjacent invalid characters', () => {
    expect(sanitizeProjectName('a   b')).toBe('a-b');
    expect(sanitizeProjectName('a--b')).toBe('a-b');
  });

  it('strips leading dots, underscores, and hyphens', () => {
    expect(sanitizeProjectName('_private')).toBe('private');
    expect(sanitizeProjectName('.hidden')).toBe('hidden');
    expect(sanitizeProjectName('-leading')).toBe('leading');
  });

  it('strips trailing hyphens left over after sanitizing', () => {
    expect(sanitizeProjectName('trailing!!!')).toBe('trailing');
  });

  it('preserves underscores and dots within the body of an already-valid name', () => {
    expect(sanitizeProjectName('my_app.v2')).toBe('my_app.v2');
  });

  it('falls back to the default name when input sanitizes to nothing', () => {
    expect(sanitizeProjectName('')).toBe(DEFAULT_PROJECT_NAME);
    expect(sanitizeProjectName('   ')).toBe(DEFAULT_PROJECT_NAME);
    expect(sanitizeProjectName('!!!///???')).toBe(DEFAULT_PROJECT_NAME);
  });

  it('truncates names past the npm max length of 214 characters', () => {
    const longName = 'a'.repeat(300);
    expect(sanitizeProjectName(longName)).toHaveLength(214);
  });
});

describe('isNonEmptyDirectory', () => {
  const scratchRoot = mkdtempSync(join(tmpdir(), 'create-sb-sanitize-test-'));

  it('returns false when the path does not exist', () => {
    expect(isNonEmptyDirectory(join(scratchRoot, 'does-not-exist'))).toBe(false);
  });

  it('returns false for an existing empty directory', () => {
    const emptyDir = join(scratchRoot, 'empty-dir');
    mkdirSync(emptyDir);
    expect(isNonEmptyDirectory(emptyDir)).toBe(false);
  });

  it('returns true for a directory containing a file', () => {
    const populatedDir = join(scratchRoot, 'populated-dir');
    mkdirSync(populatedDir);
    writeFileSync(join(populatedDir, 'keep.txt'), 'hi');
    expect(isNonEmptyDirectory(populatedDir)).toBe(true);
  });

  it('returns true when the path is an existing file, not a directory', () => {
    const filePath = join(scratchRoot, 'a-file.txt');
    writeFileSync(filePath, 'hi');
    expect(isNonEmptyDirectory(filePath)).toBe(true);
  });

  afterAll(() => {
    rmSync(scratchRoot, { recursive: true, force: true });
  });
});

describe('rewritePackageJsonName', () => {
  it('rewrites the name field and preserves other fields and key order', () => {
    const original = JSON.stringify(
      { name: 'placeholder-template', version: '0.0.0', private: true },
      null,
      2
    );

    const result = rewritePackageJsonName(original, 'my-scaffolded-app');
    const parsed: unknown = JSON.parse(result);

    expect(parsed).toEqual({
      name: 'my-scaffolded-app',
      version: '0.0.0',
      private: true,
    });
    // Original key order preserved: name first.
    expect(Object.keys(parsed as Record<string, unknown>)).toEqual(['name', 'version', 'private']);
  });

  it('drops the template description', () => {
    const original = JSON.stringify({ name: 'x', description: 'Scaffold blurb.', private: true });

    expect(JSON.parse(rewritePackageJsonName(original, 'y'))).toEqual({ name: 'y', private: true });
  });

  it('ends with a trailing newline', () => {
    const original = JSON.stringify({ name: 'x' });
    expect(rewritePackageJsonName(original, 'y').endsWith('\n')).toBe(true);
  });

  it('throws when the parsed JSON is not an object', () => {
    expect(() => rewritePackageJsonName('[]', 'y')).toThrow();
    expect(() => rewritePackageJsonName('"just a string"', 'y')).toThrow();
    expect(() => rewritePackageJsonName('null', 'y')).toThrow();
  });
});
