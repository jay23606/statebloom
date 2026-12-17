// site/scripts/lib/omit-blocks.mjs
//
// Cuts the blocks a contributor guide marks as not for the public site. A block is the lines from
// `<!-- site:omit -->` to `<!-- /site:omit -->`, markers included; the guide keeps the text (and a
// note above it saying who it is for), the generated page does not. Unbalanced markers throw, so a
// forgotten closing marker cannot silently drop the rest of a guide.

const OPEN = '<!-- site:omit -->';
const CLOSE = '<!-- /site:omit -->';

/**
 * `markdown` without its `site:omit` blocks. Blank lines left where a block was are collapsed to one.
 *
 * @param {string} markdown
 * @param {string} [label] names the source in an error
 */
export function omitSiteBlocks(markdown, label = 'markdown') {
  const lines = markdown.split('\n');
  const kept = [];
  let open = null;
  lines.forEach((line, index) => {
    const marker = line.trim();
    if (marker === OPEN) {
      if (open !== null) throw new Error(`${label}:${index + 1}: ${OPEN} inside the block opened at line ${open}`);
      open = index + 1;
    } else if (marker === CLOSE) {
      if (open === null) throw new Error(`${label}:${index + 1}: ${CLOSE} without an opening marker`);
      open = null;
    } else if (open === null) {
      kept.push(line);
    }
  });
  if (open !== null) throw new Error(`${label}:${open}: ${OPEN} is never closed`);
  return kept.join('\n').replace(/\n{3,}/g, '\n\n');
}
