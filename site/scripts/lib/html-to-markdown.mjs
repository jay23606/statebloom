// html-to-markdown.mjs: a built docs page as Markdown, for the `.md` sibling of every page that is
// not authored as Markdown (scripts/gen-markdown-mirrors.mjs). Pure functions over text.
//
// The conversion is `turndown` (the maintained HTML-to-Markdown library) with its GFM plugin for
// tables, with these rules on top:
//   - only the page's `<main>` is converted, so the header, sidebar, "On this page" list, edit link
//     and previous/next links do not appear;
//   - a `<pre>` becomes a fenced block with its text verbatim, whether or not it holds a `<code>`;
//   - a table cell holds one line: a paragraph break becomes a space and a `|` is escaped, so a
//     table stays a table;
//   - a link to a path on this site (`/concepts/`) or to a heading of the page itself (`#inputs`)
//     becomes an absolute URL, as in llms.txt, because the Markdown file has no ids to jump to.
// Buttons, scripts, styles and SVG are dropped: they carry no text a reader of the Markdown needs.
import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** `text` with the character references Astro writes into attribute values and titles decoded. */
export function decodeEntities(text) {
  return text.replaceAll(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name) => {
    if (name[0] === '#') {
      const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

/** A code fence longer than any backtick run in `text`, at least three characters. */
function fenceFor(text) {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  return '`'.repeat(Math.max(3, longest + 1));
}

/** One table cell: a single line, pipes escaped, led by `| ` when it starts its row. */
function tableCell(content, node) {
  const text = content.trim().replaceAll(/\s*\n+\s*/g, ' ').replaceAll('|', String.raw`\|`);
  const first = node.parentNode.firstElementChild === node;
  return `${first ? '| ' : ' '}${text} |`;
}

/** `href` made absolute when it is a path on this site or a fragment of the page being converted. */
function absoluteHref(href, siteUrl, pageUrl) {
  if (href.startsWith('#')) return `${pageUrl}${href}`;
  return href.startsWith('/') && !href.startsWith('//') ? `${siteUrl}${href}` : href;
}

/** One list item with a one-space marker (`- ` or `1. `), its continuation lines indented under it. */
function listItem(content, node, options) {
  const parent = node.parentNode;
  let marker = `${options.bulletListMarker} `;
  if (parent.nodeName === 'OL') {
    const start = Number(parent.getAttribute('start') ?? 1);
    marker = `${start + Array.prototype.indexOf.call(parent.children, node)}. `;
  }
  const body = content.replace(/^\n+/, '').replace(/\n+$/, '').replaceAll('\n', `\n${' '.repeat(marker.length)}`);
  return `${marker}${body}${node.nextSibling ? '\n' : ''}`;
}

function converter(siteUrl, pageUrl) {
  const turndown = new TurndownService({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    bulletListMarker: '-',
    emDelimiter: '_',
    hr: '---',
  });
  turndown.use(gfm);
  turndown.remove(['script', 'style', 'button', 'svg', 'template']);
  turndown.addRule('preformatted', {
    filter: 'pre',
    replacement: (_content, node) => {
      const text = node.textContent.replace(/\n+$/, '');
      const fence = fenceFor(text);
      // The language is `language-x` on the <code>, or the `data-language` Shiki writes on the <pre>
      // (`text` and `plaintext` name no language).
      const shiki = node.getAttribute('data-language');
      const language =
        node.querySelector('code')?.className.match(/(?:^|\s)language-(\S+)/)?.[1] ??
        (shiki === 'text' || shiki === 'plaintext' ? '' : (shiki ?? ''));
      return `\n\n${fence}${language}\n${text}\n${fence}\n\n`;
    },
  });
  turndown.addRule('tableCell', { filter: ['th', 'td'], replacement: tableCell });
  turndown.addRule('listItem', { filter: 'li', replacement: listItem });
  turndown.addRule('siteLink', {
    filter: (node) => node.nodeName === 'A' && node.getAttribute('href') !== null,
    replacement: (content, node) => {
      const text = content.trim();
      if (text === '') return '';
      const href = node.getAttribute('href');
      const url = absoluteHref(href, siteUrl, pageUrl);
      return `[${text}](${url.replaceAll(' ', '%20').replaceAll(')', '%29')})`;
    },
  });
  return turndown;
}

/** The `<main>` element's inner HTML of a built page, or the whole text when there is none. */
export function mainHtml(html) {
  return html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? html;
}

/**
 * The text of a built page's `<main>` as Markdown. `siteUrl` is the origin that links to a path on
 * the site get and `pageUrl` is the page's own address, which a link to one of its headings gets.
 */
export function htmlToMarkdown(html, siteUrl, pageUrl) {
  // A caption is moved out of its table to a paragraph before it: a table's rows follow its header
  // line directly, so a caption inside would sit on the line above the header and break the table.
  const main = mainHtml(html).replaceAll(
    /(<table\b[^>]*>)\s*<caption\b[^>]*>([\s\S]*?)<\/caption>/gi,
    '<p>$2</p>$1'
  );
  return converter(siteUrl, pageUrl)
    .turndown(main)
    .replaceAll('\u00a0', ' ')
    .replaceAll(/\n{3,}/g, '\n\n')
    .trim();
}

/** The page title and description of a built page, for the mirror's frontmatter. */
export function pageMeta(html) {
  const title = html.match(/<title>([\s\S]*?)<\/title>/i)?.[1];
  const description = html.match(/<meta\s+name="description"\s+content="([^"]*)"/i)?.[1];
  return {
    title: title === undefined ? undefined : decodeEntities(title).replace(/\s+·\s+StateBloom docs$/, ''),
    description: description === undefined ? undefined : decodeEntities(description),
  };
}
