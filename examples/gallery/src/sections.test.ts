// @vitest-environment happy-dom
// The section modules' metadata, read through the same discovery the page uses (catalog.ts). The
// element modules extend HTMLElement, so importing them needs a DOM.
import { describe, expect, it } from 'vitest';
import { GALLERY_GROUPS, orderSections, sectionModules } from './catalog.js';
import type { GallerySection } from './section.js';

const entries = Object.entries(sectionModules);

describe('gallery sections', () => {
  it('finds the section modules', () => {
    expect(entries.length).toBeGreaterThan(0);
  });

  it.each(entries)('%s exports a valid section', (path, module) => {
    const { section } = module;
    expect(section, `${path} exports no \`section\``).toBeDefined();
    expect(section.id).toBe(/^\.\/sections\/(.+)\.ts$/.exec(path)?.[1]);
    expect(section.id).toMatch(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/);
    expect(GALLERY_GROUPS).toContain(section.group);
    expect(section.module.startsWith('@statebloom/')).toBe(true);
    expect(section.title.trim()).not.toBe('');
    expect(section.summary.trim()).not.toBe('');
    expect(typeof section.render).toBe('function');
  });

  it('has unique ids', () => {
    const ids = entries.map(([, module]) => module.section.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('orderSections', () => {
  const make = (id: string, title: string, group: GallerySection['group']): GallerySection => ({
    id,
    title,
    group,
    module: `@statebloom/ui/${id}`,
    summary: 'A primitive.',
    render: () => {
      throw new Error('not rendered');
    },
  });

  it('orders by group, in the order of the union, then by title', () => {
    const ordered = orderSections([
      make('tabs', 'Tabs', 'Navigation'),
      make('input', 'Input', 'Forms'),
      make('button', 'Button', 'Actions'),
      make('checkbox', 'Checkbox', 'Forms'),
    ]);
    expect(ordered.map((section) => section.id)).toEqual(['button', 'checkbox', 'input', 'tabs']);
  });
});

describe('section keys', () => {
  const withKeys = entries.filter(([, module]) => module.section.keys !== undefined);

  it.each(withKeys)('%s lists keys with a key and an action in each row', (_path, module) => {
    const keys = module.section.keys ?? [];
    expect(keys.length).toBeGreaterThan(0);
    for (const entry of keys) {
      expect(entry.keys.trim()).not.toBe('');
      expect(entry.action.trim()).not.toBe('');
      expect(entry.action).toMatch(/[.]$/);
    }
    expect(new Set(keys.map((entry) => entry.keys)).size).toBe(keys.length);
  });

  it('gives every interactive primitive section a table', () => {
    // Sections whose demo has nothing to focus, or only plain buttons the section does not teach.
    const display = new Set([
      'avatar',
      'badge',
      'card',
      'data-list',
      'empty-state',
      'error-state',
      'item',
      'progress',
      'skeleton',
      'sparkline',
      'spinner',
      'sync-status',
    ]);
    const missing = entries
      .map(([, module]) => module.section)
      .filter((section) => section.keys === undefined && !display.has(section.id))
      .map((section) => section.id);
    expect(missing).toEqual([]);
  });
});
