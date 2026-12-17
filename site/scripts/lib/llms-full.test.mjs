import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SITE_URL } from './site-url.mjs';
import { COPYRIGHT_MARKDOWN } from './copyright.mjs';
import { buildLlmsFull, listedPages, unsourcedPages } from './llms-full.mjs';

const SITE_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const REPO_ROOT = join(SITE_ROOT, '..');
const sourceExists = (path) => existsSync(join(SITE_ROOT, path));

const LLMS_TXT = readFileSync(join(SITE_ROOT, 'public', 'llms.txt'), 'utf8');
const SKILL_COPIES = [
  'packages/view/skills/statebloom/SKILL.md',
  'packages/create-statebloom/template/.agents/skills/statebloom/SKILL.md',
];
const REFERENCE_BULLET = `- [Component Reference](${SITE_URL}/reference.md): every primitive's props.`;

describe('every page llms.txt lists has a source', () => {
  it('holds for site/public/llms.txt', () => {
    expect(listedPages(LLMS_TXT, SITE_URL).length).toBeGreaterThan(10);
    expect(unsourcedPages(LLMS_TXT, SITE_URL, sourceExists)).toEqual([]);
  });

  it('flags a re-added Component Reference bullet, which this repository cannot build', () => {
    const withBullet = `${LLMS_TXT}\n${REFERENCE_BULLET}\n`;
    expect(unsourcedPages(withBullet, SITE_URL, sourceExists)).toEqual(['reference']);
  });

  it('resolves .astro pages, Markdown pages and nested API pages, and nothing else', () => {
    const only = (...paths) => (path) => paths.includes(path);
    const text = (slug) => `[T](${SITE_URL}/${slug})`;
    expect(unsourcedPages(text('concepts/'), SITE_URL, only('src/pages/concepts.astro'))).toEqual([]);
    expect(unsourcedPages(text('tutorial.md'), SITE_URL, only())).toEqual([]);
    expect(unsourcedPages(text('api/view/'), SITE_URL, only())).toEqual([]);
    expect(unsourcedPages(text('x.md'), SITE_URL, only('src/pages/x.md'))).toEqual([]);
    expect(unsourcedPages(text(''), SITE_URL, only('src/pages/index.astro'))).toEqual([]);
    expect(unsourcedPages(text('concepts/'), SITE_URL, only())).toEqual(['concepts']);
  });

  it.each(SKILL_COPIES)('holds for the docs links in %s', (file) => {
    const skill = readFileSync(join(REPO_ROOT, file), 'utf8');
    expect(listedPages(skill, SITE_URL).length).toBeGreaterThan(10);
    expect(unsourcedPages(skill, SITE_URL, sourceExists)).toEqual([]);
  });
});

describe('the copyright notice in llms-full.txt', () => {
  const llms = `# Name\n\n> Summary.\n\n## Pages\n\n- [One](${SITE_URL}/one/): a.\n- [Two](${SITE_URL}/two/): b.\n`;
  const mirror = (title) => `---\ntitle: '${title}'\n---\n\nBody of ${title}.\n\n${COPYRIGHT_MARKDOWN}\n`;
  const full = buildLlmsFull(llms, SITE_URL, (slug) => mirror(slug));

  it('appears once, at the end, although every mirror ends with it', () => {
    expect(full.split(COPYRIGHT_MARKDOWN)).toHaveLength(2);
    expect(full.trimEnd().endsWith(COPYRIGHT_MARKDOWN)).toBe(true);
  });

  it('keeps the text of each page', () => {
    expect(full).toContain('Body of one.\n\n---');
    expect(full).toContain(`Body of two.\n\n---\n\n${COPYRIGHT_MARKDOWN}\n`);
  });
});
