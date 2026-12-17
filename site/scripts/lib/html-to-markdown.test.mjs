import { describe, expect, it } from 'vitest';
import { htmlToMarkdown, pageMeta } from './html-to-markdown.mjs';

const SITE = 'https://docs.example.dev';
const PAGE = `${SITE}/coming-from-x/`;
const convert = (main) =>
  htmlToMarkdown(`<html><body><nav>side</nav><main id="main">${main}</main><footer>foot</footer></body></html>`, SITE, PAGE);

describe('htmlToMarkdown', () => {
  it('converts only the main element', () => {
    expect(convert('<h1>T</h1><p>Text.</p>')).toBe('# T\n\nText.');
  });

  it('keeps a table a table, with code in cells, a pipe escaped and a block cell on one line', () => {
    const md = convert(`
      <div class="tablewrap"><table>
        <thead><tr><th>React</th><th>StateBloom</th></tr></thead>
        <tbody>
          <tr><td><code>useState(0)</code></td><td><p>Call it</p><p>to read</p></td></tr>
          <tr><td><code>a | b</code></td><td><em>x</em></td></tr>
        </tbody>
      </table></div>`);
    expect(md).toBe(
      [
        '| React | StateBloom |',
        '| --- | --- |',
        '| `useState(0)` | Call it to read |',
        '| `a \\| b` | _x_ |',
      ].join('\n')
    );
  });

  it('puts a table caption before the table so the header row starts its own line', () => {
    const md = convert('<table><caption>Colours</caption><thead><tr><th>A</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table>');
    expect(md).toBe('Colours\n\n| A |\n| --- |\n| 1 |');
  });

  it('fences a pre verbatim, with or without a code child, and outgrows backticks inside it', () => {
    expect(convert('<pre tabindex="0"><code>const a = 1;\n  b();</code></pre>')).toBe('```\nconst a = 1;\n  b();\n```');
    expect(convert('<pre>plain &lt;text&gt;\nline</pre>')).toBe('```\nplain <text>\nline\n```');
    expect(convert('<pre><code class="language-ts">x = `a`;\n```</code></pre>')).toBe('````ts\nx = `a`;\n```\n````');
  });

  it('fences a highlighted block as plain code with its language, without the line spans', () => {
    const shiki =
      '<pre class="astro-code" style="--shiki-light:#1f2328" tabindex="0" data-language="ts" data-code=""><code><span class="line"><span style="--shiki-light:#cf222e">const</span><span> a = 1;</span></span>\n<span class="line"><span>b();</span></span></code></pre>';
    expect(convert(shiki)).toBe('```ts\nconst a = 1;\nb();\n```');
    expect(convert(shiki.replace('"ts"', '"text"'))).toBe('```\nconst a = 1;\nb();\n```');
  });

  it('writes site paths and fragments of the page as absolute links', () => {
    expect(convert('<p><a href="/concepts/">Concepts</a>, <a href="#inputs">inputs</a>, <a href="https://x.dev/a">x</a></p>')).toBe(
      `[Concepts](${SITE}/concepts/), [inputs](${PAGE}#inputs), [x](https://x.dev/a)`
    );
  });

  it('writes lists with one-space markers and nests them', () => {
    expect(convert('<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul><ol><li>d</li><li>e</li></ol>')).toBe(
      '- a\n  - b\n- c\n\n1. d\n2. e'
    );
  });

  it('drops buttons, scripts and styles', () => {
    expect(convert('<p>Keep</p><button>Copy</button><script>go()</script><style>a{}</style>')).toBe('Keep');
  });
});

describe('pageMeta', () => {
  it('reads the title without the site suffix and the description, decoding references', () => {
    const html =
      '<head><meta name="description" content="A &quot;b&quot; &amp; c"><title>Page one · StateBloom docs</title></head>';
    expect(pageMeta(html)).toEqual({ title: 'Page one', description: 'A "b" & c' });
  });
});
