import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { descriptionFromRawJsDoc, extractExports, loadPackageProgram } from './ts-extract.mjs';

const FENCE = '```';

describe('descriptionFromRawJsDoc', () => {
  it('keeps an @word at the start of a line inside a fenced example', () => {
    const raw = ['/**', ' * A menu.', ' *', ` * ${FENCE}html`, ' * <button', ' * @click=${go}', ' * >', ` * ${FENCE}`, ' *', ' * After the fence.', ' */'].join('\n');
    expect(descriptionFromRawJsDoc(raw)).toBe(
      ['A menu.', '', `${FENCE}html`, '<button', '@click=${go}', '>', FENCE, '', 'After the fence.'].join('\n')
    );
  });

  it('still stops at a real tag outside any fence', () => {
    const raw = ['/**', ' * Summary.', ' * @param x the x', ' */'].join('\n');
    expect(descriptionFromRawJsDoc(raw)).toBe('Summary.');
  });

  it('stops at a tag that follows a closed fence', () => {
    const raw = ['/**', ' * Summary.', ` * ${FENCE}`, ' * @a', ` * ${FENCE}`, ' * @returns r', ' */'].join('\n');
    expect(descriptionFromRawJsDoc(raw)).toBe(`Summary.\n${FENCE}\n@a\n${FENCE}`);
  });

  it('throws on an unclosed fence', () => {
    const raw = ['/**', ' * Summary.', ` * ${FENCE}html`, ' * <b>', ' */'].join('\n');
    expect(() => descriptionFromRawJsDoc(raw, 'the doc of X')).toThrow(/the doc of X leaves a code fence/);
  });
});

describe('extractExports doc comments', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ts-extract-'));
  afterAll(() => rmSync(dir, { force: true, recursive: true }));

  it('returns the whole comment for an example containing @click=, and fails on an open fence', () => {
    mkdirSync(join(dir, 'src'));
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({ compilerOptions: { strict: true }, include: ['src'] }));
    writeFileSync(
      join(dir, 'src', 'index.ts'),
      [
        '/**',
        ' * Menu.',
        ' *',
        ` * ${FENCE}html`,
        ' * <button @click=${go}>',
        ' * @click=${go}',
        ` * ${FENCE}`,
        ' *',
        ' * Tail prose.',
        ' * @param x ignored',
        ' */',
        'export function menu(x: number): number { return x; }',
        '/**',
        ' * Broken.',
        ` * ${FENCE}html`,
        ' * @click=${go}',
        ' */',
        'export function broken(): void {}',
        '',
      ].join('\n')
    );
    const { program, checker } = loadPackageProgram(dir);
    expect(() => extractExports(program, checker, join(dir, 'src', 'index.ts'), dir)).toThrow(/`broken`.*open/);
    writeFileSync(join(dir, 'src', 'index.ts'), (program.getSourceFile(join(dir, 'src', 'index.ts')).text.split('/**\n * Broken.')[0]));
    const next = loadPackageProgram(dir);
    const [menu] = extractExports(next.program, next.checker, join(dir, 'src', 'index.ts'), dir);
    expect(menu.docComment).toContain('Tail prose.');
    expect(menu.docComment).toContain('@click=${go}');
    expect(menu.docComment).not.toContain('ignored');
  });
});
