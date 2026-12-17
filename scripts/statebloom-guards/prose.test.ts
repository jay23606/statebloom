// scripts/lib/statebloom-prose.mjs: which text of a page counts as prose. The docs site prints code
// with `<CodeBlock code={...} />`; that code must not count toward the em-dash and pattern limits,
// as the `<pre>` it replaced did not.

import { describe, expect, it } from 'vitest';
import { proseOf } from '../lib/statebloom-prose.mjs';

describe('proseOf an Astro page', () => {
  it('blanks a CodeBlock whose code holds a self-closing tag, an arrow, quotes and braces', () => {
    const page = [
      '<p>Before — prose.</p>',
      '<CodeBlock lang="tsx" code={`// a — comment',
      'const el = <Button label="it\'s" />;',
      'const f = (x) => ({ a: `${x}` });`} />',
      '<p>After — prose.</p>',
    ].join('\n');
    const prose = proseOf('page.astro', page);
    expect(prose.split('\n')).toHaveLength(5);
    expect(prose.match(/—/g)).toHaveLength(2);
    expect(prose).not.toContain('comment');
    expect(prose).toContain('After');
  });

  it('keeps the prose between two CodeBlocks', () => {
    const page =
      '<CodeBlock lang="ts" code={a} />\n<p>Between — text.</p>\n<CodeBlock lang="ts" code={`b — c`} />';
    const prose = proseOf('page.astro', page);
    expect(prose).toContain('Between — text.');
    expect(prose.match(/—/g)).toHaveLength(1);
  });
});
