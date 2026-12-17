// focusable-pre.mjs
//
// Makes every <pre> in the built docs site keyboard-focusable (`tabindex="0"`), so a keyboard user
// can scroll a code block that overflows horizontally (WCAG 2.1.1; axe scrollable-region-focusable).
// It runs once, on the built HTML, from the focusable-pre integration in astro.config.mjs, so no
// .astro page or Markdown source has to set the attribute by hand. A <pre> that already carries a
// tabindex keeps it. scripts/statebloom-guards/docs-site-build-output.mjs fails a build where a
// <pre> is not focusable.

import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** `html` with `tabindex="0"` added to every <pre> that has no tabindex. */
export function focusablePre(html) {
  return html.replace(/<pre\b([^>]*)>/gi, (tag, attributes) =>
    /\stabindex\s*=/i.test(attributes) ? tag : `<pre${attributes} tabindex="0">`
  );
}

/** Rewrites every .html file under `dir`, recursively, with focusablePre. */
export async function makeCodeBlocksFocusable(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      await makeCodeBlocksFocusable(path);
    } else if (entry.name.endsWith('.html')) {
      const html = await readFile(path, 'utf8');
      const next = focusablePre(html);
      if (next !== html) await writeFile(path, next);
    }
  }
}
