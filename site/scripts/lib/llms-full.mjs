// Builds llms-full.txt (the llmstxt.org "full" companion) from the pages site/public/llms.txt lists.
// Pure functions over text; scripts/gen-llms-full.mjs does the file I/O against a built `dist/`.

export const LLMS_FULL_FILE = 'llms-full.txt';

/** Page paths (no leading or trailing slash, no `.md`) llms.txt links on `siteUrl`, in order, once each. */
export function listedPages(llmsText, siteUrl) {
  const origin = siteUrl.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
  const pattern = new RegExp(`\\[([^\\]]*)\\]\\(${origin}(/[^)\\s]*)\\)`, 'g');
  const seen = new Set();
  const pages = [];
  for (const [, title, rawPath] of llmsText.matchAll(pattern)) {
    const slug = rawPath
      .split('#')[0]
      .split('?')[0]
      .replace(/^\/+|\/+$/g, '')
      .replace(/\.md$/, '');
    // The full file does not contain itself.
    if (slug === LLMS_FULL_FILE || seen.has(slug)) continue;
    seen.add(slug);
    pages.push({ slug, title });
  }
  return pages;
}

/**
 * Pages whose Markdown source is written under `src/pages/` by a generator that runs before the
 * build and is gitignored (gen-api-reference.mjs: `tutorial` and `api/**`; gen-designer-docs.mjs:
 * `tokens`, `override-contract`). There is no generator for a Component Reference page here.
 */
const GENERATED_PAGES = new Set(['tutorial', 'tokens', 'override-contract']);

/** True when `slug` has a page source: an `.astro` or `.md` file under `src/pages/`, or a registered generator's output. */
export function hasPageSource(slug, sourceExists) {
  if (GENERATED_PAGES.has(slug) || slug.startsWith('api/')) return true;
  const base = slug === '' ? 'index' : slug;
  return ['astro', 'md'].some(
    (ext) => sourceExists(`src/pages/${base}.${ext}`) || sourceExists(`src/pages/${base}/index.${ext}`)
  );
}

/** Slugs `text` links on `siteUrl` that have no source. `sourceExists(path)` takes a path relative to the site root. */
export function unsourcedPages(text, siteUrl, sourceExists) {
  return listedPages(text, siteUrl)
    .map(({ slug }) => slug)
    .filter((slug) => !hasPageSource(slug, sourceExists));
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeEntities(text) {
  return text.replaceAll(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name) => {
    if (name[0] === '#') {
      const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

const stripTags = (html) => html.replaceAll(/<[^>]*>/g, '');

/** Inline code: a delimiter longer than any backtick run inside, padded when the text edges are backticks. */
function codeSpan(text) {
  const longestRun = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(longestRun + 1);
  return longestRun > 0 && /^`|`$/.test(text) ? `${fence} ${text} ${fence}` : `${fence}${text}${fence}`;
}

/** The text of a built page's `<main>` as Markdown. Covers the constructs the docs pages use. */
export function htmlToMarkdown(html, siteUrl) {
  const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  let text = main ? main[1] : html;
  text = text
    .replaceAll(/<!--[\s\S]*?-->/g, '')
    .replaceAll(/<(script|style|button|svg|template)\b[\s\S]*?<\/\1>/gi, '');

  const blocks = [];
  text = text.replaceAll(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi, (_, inner) => {
    blocks.push(`\n\n\`\`\`\n${decodeEntities(stripTags(inner)).replace(/\n+$/, '')}\n\`\`\`\n\n`);
    return `\u0000${blocks.length - 1}\u0000`;
  });

  text = text
    .replaceAll(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (_, inner) => codeSpan(stripTags(inner)))
    .replaceAll(/<a\b[^>]*?href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href, inner) => {
      const url = href.startsWith('/') ? `${siteUrl}${href}` : href;
      return `[${stripTags(inner).trim()}](${url})`;
    })
    .replaceAll(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, '**$2**')
    .replaceAll(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, '*$2*')
    .replaceAll(
      /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi,
      (_, level, inner) => `\n\n${'#'.repeat(Number(level))} ${stripTags(inner).replaceAll(/\s+/g, ' ').trim()}\n\n`
    )
    .replaceAll(/<li\b[^>]*>/gi, '\n- ')
    .replaceAll(/<\/t[dh]>/gi, ' | ')
    .replaceAll(/<\/?(p|div|aside|section|article|ul|ol|table|thead|tbody|tr|blockquote|details|summary|figure|dl|dt|dd)\b[^>]*>|<br\s*\/?>/gi, '\n\n');

  text = decodeEntities(stripTags(text))
    .split('\n')
    .map((line) => line.replaceAll(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replaceAll(/\n{3,}/g, '\n\n')
    .replaceAll(/\u0000(\d+)\u0000/g, (_, i) => blocks[Number(i)]);
  return text.replaceAll(/\n{3,}/g, '\n\n').trim();
}

/** Drops a leading `---` frontmatter block from a Markdown mirror. */
export function stripFrontmatter(markdown) {
  return markdown.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').trim();
}

/**
 * The full file: llms.txt's title and summary, then each listed page's text under its title and URL.
 * `readPage(slug)` returns `{ markdown }` or `{ html }` for a listed page and throws when it is missing.
 */
export function buildLlmsFull(llmsText, siteUrl, readPage) {
  const head = llmsText.split(/^## /m)[0].trim();
  const sections = listedPages(llmsText, siteUrl).map(({ slug, title }) => {
    const page = readPage(slug);
    const body =
      page.markdown === undefined
        ? htmlToMarkdown(page.html, siteUrl)
        : stripFrontmatter(page.markdown);
    return `---\n\n<!-- page: ${title} -->\nSource: ${siteUrl}/${slug ? `${slug}/` : ''}\n\n${body}`;
  });
  return `${head}\n\nThis file holds the text of every page llms.txt lists, in that order, generated from the site build.\n\n${sections.join('\n\n')}\n`;
}
