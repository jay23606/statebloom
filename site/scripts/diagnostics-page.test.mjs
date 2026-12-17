import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DIAGNOSTICS } from '../../packages/view/src/diagnostic-registry.ts';

// The diagnostics page is written by hand: one h3 section per registry entry, grouped under one h2
// per hundred, in code order. Each section has its slug (`id` of the h3; the registry's URLs use it)
// and its code (`id="SB201"`, an empty span inside the heading) as anchors. This reads the .astro
// source and checks that structure against the registry, so a section added, moved or left without
// an anchor fails here instead of on the live site.
const page = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'pages', 'diagnostics.astro'),
  'utf8'
);

const ids = [...page.matchAll(/<(\w+)\s+id="([^"]+)"/g)].map((m) => ({ tag: m[1], id: m[2] }));
const sections = [...page.matchAll(/<h3 id="([^"]+)">(<span id="(SB\d{3})"><\/span>)?/g)].map((m) => ({
  anchor: m[1],
  code: m[3],
}));

describe('diagnostics page', () => {
  it('has every registry code as an anchor on the page', () => {
    const onPage = new Set(ids.map((x) => x.id));
    const missing = DIAGNOSTICS.flatMap((d) => [d.anchor, d.code]).filter((id) => !onPage.has(id));
    expect(missing).toEqual([]);
  });

  it('puts each code anchor inside the heading of the section the slug names', () => {
    expect(sections.map((s) => [s.anchor, s.code])).toEqual(DIAGNOSTICS.map((d) => [d.anchor, d.code]));
  });

  it('orders the sections like the registry', () => {
    const order = ids.filter((x) => x.tag === 'h3').map((x) => x.id);
    expect(order).toEqual(DIAGNOSTICS.map((d) => d.anchor));
  });

  it('has one h2 group heading before the first code of each hundred', () => {
    const headings = [...page.matchAll(/<h([23]) id="([^"]+)"/g)].map((m) => [m[1], m[2]]);
    const grouped = headings.slice(headings.findIndex(([, id]) => id === 'statebloom-help') + 1);
    const expected = [];
    let area = '';
    for (const d of DIAGNOSTICS) {
      if (d.code[2] !== area) {
        area = d.code[2];
        expected.push('2');
      }
      expected.push('3');
    }
    expect(grouped.map(([level]) => level)).toEqual(expected);
  });
});
