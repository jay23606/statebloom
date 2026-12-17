import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { GLOSSARY } from './lib/glossary.mjs';
import { HOW_DO_I } from './lib/how-do-i.mjs';
import { listFiles } from './lib/docs-nav.mjs';
import {
  assertEntryLinks,
  brokenLink,
  entryLinkProblems,
  entryLinks,
  markdownAnchors,
} from './lib/link-check.mjs';

const pagesDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'pages');

const REQUIRED_TERMS = [
  'signal',
  'computed',
  'effect',
  'controller',
  'MountHost',
  'mount*',
  'kernel',
  'fromObject',
  'island',
  'ownership profile',
  'eject',
  'host app',
  'light DOM',
  'props and properties',
  'projection',
  'intent',
];

describe('the glossary', () => {
  it('defines every term the docs use in a sense of their own', () => {
    const terms = GLOSSARY.map((entry) => entry.term.replaceAll('`', '').toLowerCase());
    for (const term of REQUIRED_TERMS) expect(terms).toContain(term.toLowerCase());
  });

  it('gives each entry a stable id that is unique and a valid anchor', () => {
    const ids = GLOSSARY.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/);
  });

  it('is linked from pages only by ids it has', () => {
    const ids = new Set(GLOSSARY.map((entry) => entry.id));
    const used = [];
    for (const file of listFiles(pagesDir).filter((name) => /\.(astro|md)$/.test(name))) {
      const text = readFileSync(join(pagesDir, file), 'utf8');
      for (const [, id] of text.matchAll(/href="\/glossary\/#([^"]*)"/g)) used.push({ file, id });
    }
    expect(used.filter(({ id }) => !ids.has(id))).toEqual([]);
  });
});

describe('the glossary and How-do-I link check', () => {
  it('finds every link of the committed entries and rows resolving', () => {
    expect(entryLinkProblems()).toEqual([]);
    expect(() => assertEntryLinks()).not.toThrow();
  });

  it('checks every entry and every row, a guide and an example each', () => {
    const links = entryLinks();
    expect(links.filter(({ entry }) => entry.startsWith('glossary entry'))).toHaveLength(GLOSSARY.length);
    const examples = HOW_DO_I.filter((row) => row.example).length;
    expect(links.filter(({ entry }) => entry.startsWith('how-do-i row'))).toHaveLength(HOW_DO_I.length + examples);
  });

  it('fails a glossary entry whose page does not exist, naming the entry', () => {
    const glossary = [{ id: 'signal', term: 'signal', definition: 'x', see: { title: 'x', path: '/no-such-page/#signals' } }];
    expect(entryLinkProblems(undefined, entryLinks(glossary, []))).toEqual([
      'glossary entry "signal" links /no-such-page/#signals: /no-such-page/ is not a page under src/pages/.',
    ]);
  });

  it('fails a glossary entry whose anchor does not exist, naming the entry', () => {
    const glossary = [{ id: 'signal', term: 'signal', definition: 'x', see: { title: 'x', path: '/concepts/#no-such-section' } }];
    expect(entryLinkProblems(undefined, entryLinks(glossary, []))).toEqual([
      'glossary entry "signal" links /concepts/#no-such-section: /concepts/ has no element with id "no-such-section".',
    ]);
  });

  it('fails a How-do-I row whose guide or example is gone, naming the row', () => {
    const [first] = HOW_DO_I;
    const rows = [
      { ...first, guide: { title: 'x', path: '/concepts/#nothing' } },
      { ...first, example: { label: 'x', repoPath: 'packages/no-such-file.ts' } },
    ];
    expect(entryLinkProblems(undefined, entryLinks([], rows))).toEqual([
      `how-do-i row "${first.need}" links https://docs.statebloom.dev/concepts/#nothing: /concepts/ has no element with id "nothing".`,
      `how-do-i row "${first.need}" links https://github.com/statebloom/statebloom/blob/main/packages/no-such-file.ts: packages/no-such-file.ts is not a file or directory of the repository.`,
    ]);
  });

  it('fails an anchor on a Markdown example that has no such heading', () => {
    const url = 'https://github.com/statebloom/statebloom/blob/main/packages/testing/README.md#no-such-heading';
    expect(brokenLink(url)).toBe('packages/testing/README.md has no heading or id "no-such-heading"');
  });

  it('reads a heading of a heading-slugged Markdown page like Astro does', () => {
    const anchors = markdownAnchors('# T\n\n## Stage 2 → Stage 3: the eject\n\n```\n## not a heading\n```\n\n## Again\n\n## Again\n');
    expect([...anchors]).toEqual(['t', 'stage-2--stage-3-the-eject', 'again', 'again-1']);
  });

  it('rejects a link that is neither a page of the site nor a file of the repository', () => {
    expect(brokenLink('https://example.com/x')).toContain('is neither a page of this site');
  });
});
