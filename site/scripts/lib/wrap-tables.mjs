// wrap-tables.mjs
//
// Puts every <table> of a docs page in a box that scrolls sideways by itself, so a wide table does
// not make the page scroll at 320px (WCAG 1.4.10). The box takes focus and has a name, so a
// keyboard user can scroll it and a screen reader says what it is (WCAG 2.1.1; axe
// scrollable-region-focusable). DocsLayout.astro runs it on the rendered page, so no page or
// generator writes a wrapper. scripts/check-docs-reflow.mjs checks the built pages.

import { plainText } from './page-contents.mjs';

const escapeAttribute = (text) =>
  text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

/**
 * `html` with each table wrapped in `<div class="table-scroll">`. The box is named after the table's
 * `<caption>`, else after the heading before the table, else after `title` (the page's); a repeated
 * name gets a number.
 */
export function wrapTables(html, title) {
  let heading = title;
  const uses = new Map();
  return html.replaceAll(
    /<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>|<table\b[\s\S]*?<\/table>/g,
    (match, headingHtml) => {
      if (headingHtml !== undefined) {
        heading = plainText(headingHtml) || heading;
        return match;
      }
      const caption = /<caption\b[^>]*>([\s\S]*?)<\/caption>/.exec(match)?.[1];
      const base = caption === undefined ? `Table: ${heading}` : plainText(caption);
      const count = (uses.get(base) ?? 0) + 1;
      uses.set(base, count);
      const name = count === 1 ? base : `${base} (${count})`;
      return `<div class="table-scroll" role="group" tabindex="0" aria-label="${escapeAttribute(name)}">${match}</div>`;
    }
  );
}
