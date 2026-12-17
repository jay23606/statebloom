#!/usr/bin/env node
// gen-api-reference.mjs
//
// Renders the site's generated doc pages: the API reference (src/pages/api/<pkg>.md, one per package
// in `PACKAGES`, plus src/pages/api/<pkg>/<subpath>.md for @statebloom/view's `RUNTIME_SUBPATHS`),
// a copy of each package page at packages/<pkg>/API.md, and the tutorial (src/pages/tutorial.md,
// from guides/one_spectrum_tutorial.md). Each package page is that package's README,
// copied verbatim with relative links rewritten, plus a "Public exports" table extracted by a real
// type checker (`lib/ts-extract.mjs`; see its header). Background: site/README.md, "How the API
// reference is generated".
//
// It also writes packages/view/help-exports.json, the export index `statebloom-help` (shipped in the
// @statebloom/view tarball) reads offline: one record per export of each package entry point and
// view subpath, with kind, signature, first doc paragraph and the link to its API reference entry.
//
// Usage: `npm run gen:api` (in `site/`), then `npx astro build`. A build-time step, like
// sync-gallery.mjs: all output is generated and gitignored, never committed or edited by hand.
// Exit: 0 on success; 1 on any failure, with every `missingDocs` and `brokenLinks` entry listed.
//
// Rules (also stated for readers in src/pages/api-reference.astro):
//   - Every exported symbol in a covered barrel/subpath resolves a non-empty doc comment from
//     (a) JSDoc on its own declaration, (b) the barrel's one-line comment on the re-export, or
//     (c) only for files in `AC4_PRIMARY_EXPORTS`, the module-header prose rendered inline for that
//     file's primary export. Exceptions go in `KNOWN_UNDOCUMENTED_EXPORTS`.
//   - Every rewritten relative link resolves to a known in-site route or a real repo path.
//   - The tutorial is outside the doc-comment rule: it is prose, not a package surface.
//   - API.md has no Astro frontmatter. `scripts/statebloom-pack-check.mjs` checks it is in each
//     tarball but never runs this script; regenerate it before that check.

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectExamples } from './lib/doc-examples.mjs';
import { SITE_URL } from './lib/site-url.mjs';
import { extractExports, loadPackageProgram } from './lib/ts-extract.mjs';
import { publicSourceUrl, sourceLink } from './lib/public-repo.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(SITE_ROOT, '..');
const PACKAGES_DIR = path.join(REPO_ROOT, 'packages');
const OUT_DIR = path.join(SITE_ROOT, 'src', 'pages', 'api');
const TUTORIAL_SRC_REPO_RELATIVE = 'guides/one_spectrum_tutorial.md';
const TUTORIAL_OUT = path.join(SITE_ROOT, 'src', 'pages', 'tutorial.md');

// Directory names under packages/; each directory matches its package's npm name. Used for all
// filesystem/route lookups below.
const KNOWN_PACKAGE_PAGES = new Set(['view', 'local-first', 'boundaries', 'core', 'observe']);

const PACKAGES = ['view', 'local-first', 'boundaries', 'core', 'observe'];

// Published npm package name per directory, used only for reader-facing text
// (frontmatter title/description); routes and file paths stay directory-based above.
const NPM_PACKAGE_NAME = {
  view: '@statebloom/view',
  'local-first': '@statebloom/local-first',
  boundaries: '@statebloom/boundaries',
  core: '@statebloom/core',
  observe: '@statebloom/observe',
};

// @statebloom/view's adopter-facing subpaths (packages/view/package.json's `exports` map, not the
// README prose, which only names them). `/bundle` is excluded: the package's own README calls it
// "discouraged... not for production", so this reference does not present it as a first-class entry
// point.
const RUNTIME_SUBPATHS = [
  { entryRelative: 'src/view.ts', slug: 'view', summary: 'The lean authoring path: `defineView`, `signal`/`computed`/`effect`, the templating surface and the small helpers, without `AnchorController`, `AnimationController` or their packages.' },
  { entryRelative: 'src/signals.ts', slug: 'signals', summary: 'The reactivity core alone — `signal`/`computed`/`effect`/`batch`/`untrack`/`on` — for a consumer that wants reactivity without the renderer.' },
  { entryRelative: 'src/latency-budget.ts', slug: 'latency-budget', summary: 'The `measureBudget`/`assertWithinBudget` timing-budget gate, standalone and engine-free.' },
  { entryRelative: 'src/forms/index.ts', slug: 'forms', summary: 'The day-one form primitives — `field`/`fieldA11y`, `fieldArray`, `formErrorSummary`, `FormAssociatedElement`, `DeclarativeFormElement`.' },
  { entryRelative: 'src/virtual-list.ts', slug: 'virtual-list', summary: 'The `createVirtualList` renderer and its types, without the rest of the root barrel.' },
  { entryRelative: 'src/table-entry.ts', slug: 'table', summary: 'The headless `createTable` and its opt-in `applyTableQuery` row model.' },
  { entryRelative: 'src/context.ts', slug: 'context', summary: 'The Context Protocol pair: `createContext`, `ContextProvider`, `ContextConsumer`, `ContextRequestEvent` and `consume`.' },
  { entryRelative: 'src/announcer.ts', slug: 'announcer', summary: 'The screen-reader announcer: `announce`, `teardownAnnouncer` and their options and timing constants.' },
  { entryRelative: 'src/anchor-controller.ts', slug: 'anchor', summary: 'Anchored positioning on its own: `AnchorController`, its engine and options, and `Placement`.' },
  { entryRelative: 'src/overlays/index.ts', slug: 'overlays', summary: 'The headless overlay shells — `OverlayElement`, `PopoverElement`, `TooltipElement`, `MenuElement`, `ToasterElement`, `ComboboxElement`, `SelectElement`.' },
];

// The interactive primitives whose own module-header comment carries the WAI-ARIA
// role/keyboard-model/focus-behaviour prose no per-symbol JSDoc captures. Keyed by the file's path
// relative to `packages/view/src/`; the value is the exported symbol that comment block is
// attached to when this script renders it (once per file, under that symbol's entry).
const AC4_PRIMARY_EXPORTS = new Map([
  ['overlays/combobox.ts', 'ComboboxElement'],
  ['overlays/select.ts', 'SelectElement'],
  ['overlays/menu-element.ts', 'MenuElement'],
  ['overlays/overlay-element.ts', 'OverlayElement'],
  ['overlays/popover-element.ts', 'PopoverElement'],
  ['overlays/tooltip-element.ts', 'TooltipElement'],
  ['overlays/toaster-element.ts', 'ToasterElement'],
  ['radio-group.ts', 'RadioGroupElement'],
  ['toggle-group.ts', 'ToggleGroupElement'],
  ['accordion.ts', 'AccordionElement'],
  ['table.ts', 'createTable'],
]);

// Exports allowed to lack a doc comment. Any export not listed here, including a new export added
// to a listed file, fails the build without one. Keyed `<repo-relative source file>#<export name>`
// so a rename or removal cannot accidentally exempt an unrelated symbol. Remove an entry once that
// export gets a real doc comment.
const KNOWN_UNDOCUMENTED_EXPORTS = new Set([]);

// Collected across the whole run, reported together, then fail() once at the end.
const missingDocs = [];
const brokenLinks = [];

function fail(message) {
  console.error(`\nFAIL ${message}\n`);
  process.exit(1);
}

/** The anchor GitHub gives a markdown heading: lower-cased, every character other than a letter,
 * digit, `_`, `-` or space dropped, spaces turned into `-` (`overlays/menubar-element.ts` ->
 * `overlaysmenubar-elementts`). */
function githubHeadingSlug(heading) {
  return heading
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_\- ]/gu, '')
    .replace(/ /g, '-');
}

// ── Relative link rewriting (shared: README pages + the tutorial page) ──────

/**
 * Rewrite a doc's relative markdown links so nothing 404s once the doc is copied onto the site.
 * `baseDir` is the source file's own directory, given repo-root-relative in POSIX form (e.g.
 * `'packages/view'` for a package README, `'guides'` for the tutorial doc). Every
 * relative link in `markdown` is resolved against it to get a repo-relative target, then mapped to
 * either an in-site route (a package API page) or a GitHub URL on `main`.
 *
 * Absolute URLs, in-page anchors (`#...`), and site-root-relative links (`/...`) pass through
 * untouched. Everything else is assumed to be a real in-repo relative path. Resolving it against
 * `baseDir` (rather than pattern-matching the raw `../`/`./` prefix) is what lets one function
 * serve both the packages/<pkg>/ directory depth and the guides directory's. Every such target is
 * checked to exist in the repo (or be a known in-site route); a target that resolves to neither is
 * recorded in `brokenLinks` instead of being shipped as a 404.
 */
function rewriteRelativeLinks(markdown, baseDir) {
  return markdown.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (whole, text, url) => {
    if (/^https?:\/\//.test(url) || url.startsWith('#') || url.startsWith('/')) return whole;
    const [pathPart, hash] = url.split('#');
    const hashSuffix = hash ? `#${hash}` : '';

    const resolved = path.posix.normalize(path.posix.join(baseDir, pathPart)).replace(/\/$/, '');

    // A link to a published package (its README, or just the package directory) — send it to that
    // package's own site page instead of GitHub, since we render it too.
    const siblingPkg = resolved.match(/^packages\/([^/]+)(\/README\.md)?$/);
    if (siblingPkg && KNOWN_PACKAGE_PAGES.has(siblingPkg[1])) {
      return `[${text}](/api/${siblingPkg[1]}/${hashSuffix})`;
    }

    if (!existsSync(path.join(REPO_ROOT, resolved))) {
      brokenLinks.push({ resolved, sourceContext: baseDir, text });
      // Still emit a link (a GitHub blob URL) rather than leaving a dangling relative path in the
      // generated output. The build fails on this below regardless, but whoever diagnoses the
      // failure benefits from seeing what the broken link would have pointed at.
    }

    if (resolved.startsWith('examples/')) {
      return sourceLink(text, resolved, { tree: true });
    }

    // Everything else in-repo (docs/, apps/, a non-README package file, ...) that is not otherwise
    // covered goes to GitHub rather than shipping a 404 for a page this site does not publish.
    return sourceLink(text, resolved, { suffix: hashSuffix });
  });
}

// ── Doc-comment rendering ────────────────────────────────────────────────────

/** Render a checker-extracted JSDoc comment as markdown: `{@link Target}`/`{@link Target label}` tags
 * become inline code, never an unverified hyperlink (the link policy forbids shipping a cross-link
 * this script has not checked resolves anywhere, and a same-page anchor slug is not reliably
 * predictable without re-parsing Astro's own heading-id output). Multi-paragraph text (a blank
 * comment line in the source) is preserved as real markdown paragraph breaks, so the comment is
 * rendered in full and never truncated to a summary line. */
function formatDocComment(text) {
  if (!text) return '';
  return text.replace(/\{@link\s+([^\s}]+)(?:\s+([^}]+))?\}/g, (whole, target, label) => {
    return `\`${label ?? target}\``;
  });
}

// ── Per-export markdown rendering ────────────────────────────────────────────

function githubLinkFor(entry) {
  if (entry.isExternal || !entry.sourceFile) return null;
  const lineSuffix = entry.sourceLine ? `#L${entry.sourceLine}` : '';
  return publicSourceUrl(entry.sourceFile, { suffix: lineSuffix });
}

/**
 * Render one export's full entry: a heading, its fenced signature block (generics, parameter
 * names/types/defaults, option fields, return type, read straight off the resolved declaration),
 * its full doc comment, a source link, a module-design-context note (once per file, when that
 * file's header carries design/rationale prose its own JSDoc does not), an accessibility /
 * keyboard-model block (once per file, for the files in `AC4_PRIMARY_EXPORTS`, inlining the full
 * module-header text, since that text is the point there), and a compiled, tested example when one
 * is registered for this export's name.
 */
function renderEntry(entry, ctx) {
  const out = [];
  const kindLabel = entry.kind === 'unresolved' ? 'unresolved' : entry.kind;
  out.push(`### \`${entry.name}\``, '', `_${kindLabel}_`, '');

  out.push('```ts', entry.signatureLines.join('\n'), '```', '');

  // Primary exports in `AC4_PRIMARY_EXPORTS` document their own class via the full module-header
  // block rendered below, so skip the "no doc comment" placeholder right above it for those
  // entries.
  const ac4Name = ctx.ac4PrimaryByFile.get(entry.sourceFile);
  const isAc4Primary = ac4Name === entry.name;

  const doc = formatDocComment(entry.docComment);
  if (doc) {
    out.push(doc, '');
  } else if (!isAc4Primary) {
    out.push('_(no doc comment)_', '');
  }

  const link = githubLinkFor(entry);
  if (link) {
    out.push(`**Source:** [\`${entry.sourceFile}:${entry.sourceLine}\`](${link})`, '');
  } else if (entry.isExternal) {
    out.push(`**Source:** re-exported from the [\`${entry.externalPackage}\`](https://www.npmjs.com/package/${entry.externalPackage}) package — see its own documentation.`, '');
  } else if (entry.sourceFile) {
    out.push(`**Source:** ${sourceLink(`\`${entry.sourceFile}\``, entry.sourceFile)} _(compiled output remapped to real source; exact line unavailable)_`, '');
  }

  // Render the file's full module header, once, under its designated primary export.
  if (isAc4Primary && !ctx.ac4Rendered.has(entry.sourceFile)) {
    ctx.ac4Rendered.add(entry.sourceFile);
    out.push(
      '#### Accessible role, keyboard interaction, and focus behavior',
      '',
      "_Generated from this file's own module-header comment — not paraphrased:_",
      '',
      '> ' + formatDocComment(entry.moduleHeader.text).split('\n').join('\n> '),
      ''
    );
  } else if (
    (entry.moduleHeader?.hasDesignMarker || entry.moduleHeader?.designNotes) &&
    !ctx.ac2Noted.has(entry.sourceFile)
  ) {
    // This file's design/lifecycle/ownership rationale lives in its header, its package's DESIGN.md
    // section, or both, and no per-symbol doc repeats it; link to each, once per file.
    ctx.ac2Noted.add(entry.sourceFile);
    const places = [];
    if (entry.moduleHeader.hasDesignMarker) {
      places.push(`the header of ${sourceLink(`\`${entry.sourceFile}\``, entry.sourceFile)}`);
    }
    const notes = entry.moduleHeader.designNotes;
    if (notes) {
      places.push(
        sourceLink(`\`${notes.path}\` § \`${notes.heading}\``, notes.path, { suffix: `#${githubHeadingSlug(notes.heading)}` })
      );
    }
    out.push(
      `**Design context:** the rationale beyond this entry's own doc comment is in ${places.join(' and ')}.`,
      ''
    );
  }

  // A compiled, tested example, when one is registered for this export's name.
  const example = ctx.examples.get(entry.name);
  if (example) {
    out.push(
      '#### Example (compiled & tested — extracted verbatim, not hand-typed)',
      '',
      `Sourced from ${sourceLink(`\`${example.repoRelativePath}:${example.startLine}-${example.endLine}\``, example.repoRelativePath, { suffix: `#L${example.startLine}-L${example.endLine}` })} — ${example.note}`,
      '',
      '```ts',
      example.code,
      '```',
      ''
    );
  }

  // Doc-coverage check.
  const key = entry.sourceFile ? `${entry.sourceFile}#${entry.name}` : null;
  if (!entry.docComment && ac4Name !== entry.name && !entry.isExternal) {
    if (!key || !KNOWN_UNDOCUMENTED_EXPORTS.has(key)) {
      missingDocs.push({ file: ctx.pageLabel, key: key ?? entry.name, name: entry.name });
    }
  }

  return out.join('\n');
}

function renderExportsSection(pageLabel, entries, examples, sourceRepoRelativeForLink) {
  const ac4PrimaryByFile = new Map(
    [...AC4_PRIMARY_EXPORTS].map(([rel, name]) => [`packages/view/src/${rel}`, name])
  );
  const ctx = { ac2Noted: new Set(), ac4PrimaryByFile, ac4Rendered: new Set(), examples, pageLabel };

  const byKind = { class: 0, const: 0, function: 0, interface: 0, type: 0, unresolved: 0 };
  for (const e of entries) byKind[e.kind] = (byKind[e.kind] ?? 0) + 1;

  const toc = entries
    .map((e) => `\`${e.name}\``)
    .join(', ');

  const body = entries.map((e) => renderEntry(e, ctx)).join('\n---\n\n');

  return [
    '## Public exports (generated)',
    '',
    `Derived from ${sourceLink(`\`${sourceRepoRelativeForLink}\``, sourceRepoRelativeForLink)} ` +
      `by \`site/scripts/gen-api-reference.mjs\` (via a real TypeScript-Compiler-API type checker) ` +
      `on every site build — signatures, generics, option fields, and return types are read off the ` +
      `actual resolved declaration, never hand-transcribed, so this section cannot drift from the ` +
      `package's real exports. ${entries.length} exports (${byKind.function} functions, ` +
      `${byKind.class} classes, ${byKind.interface} interfaces, ${byKind.type} type aliases, ` +
      `${byKind.const} consts).`,
    '',
    `_All exports on this page: ${toc}_`,
    '',
    '---',
    '',
    body,
    '',
  ].join('\n');
}

// ── Markdown emission — package pages ────────────────────────────────────────

/** `depth` is how many directories `src/pages/api/...` this page lives under (2 for
 * `src/pages/api/<pkg>.md`, 3 for `src/pages/api/<pkg>/<subpath>.md`); it determines how many
 * `../` segments reach `src/layouts/` from wherever Astro resolves this file's own relative
 * frontmatter `layout` from. */
function frontmatterFor(pkg, subtitle, depth = 2) {
  const npmName = NPM_PACKAGE_NAME[pkg] ?? pkg;
  const title = subtitle ? `${npmName}${subtitle} — API Reference` : `${npmName} — API Reference`;
  const layoutPath = `${'../'.repeat(depth)}layouts/MarkdownDocsLayout.astro`;
  return [
    '---',
    `layout: ${layoutPath}`,
    `title: '${title}'`,
    `description: 'Published-surface reference for ${npmName}${subtitle ?? ''}, generated from its real TypeScript declarations.'`,
    '---',
  ].join('\n');
}

/** The tarball-bundled sibling of `src/pages/api/<pkg>.md`: same README + exports
 * content, no Astro frontmatter (meaningless outside this site), written to the package's own
 * directory so `pnpm pack` picks it up as an ordinary file. See site/README.md, "How the API reference is generated", for why
 * this script (not `statebloom-pack-check.mjs`) owns the write. */
function writePackageApiMd(pkg, readmeRewritten, exportsSection) {
  const content = [
    `# ${NPM_PACKAGE_NAME[pkg]} — API Reference`,
    '',
    `> Generated by \`site/scripts/gen-api-reference.mjs\` from ${sourceLink(`\`packages/${pkg}/README.md\``, `packages/${pkg}/README.md`)} ` +
      `and the package's real TypeScript declarations — do not edit this file directly, it is generated ` +
      `(gitignored) output. Regenerate via \`cd site && npm install && npm run gen:api\`. The live ` +
      `rendered version is at ${SITE_URL}/api/${pkg}/.`,
    '',
    readmeRewritten.trimEnd(),
    '',
    exportsSection,
  ].join('\n');

  const outPath = path.join(PACKAGES_DIR, pkg, 'API.md');
  writeFileSync(outPath, content, 'utf8');
  return outPath;
}

function generatePackagePage(pkg, examples) {
  const readmePath = path.join(PACKAGES_DIR, pkg, 'README.md');
  if (!existsSync(readmePath)) fail(`README not found: ${readmePath}`);
  const readmeRaw = readFileSync(readmePath, 'utf8');
  const readmeRewritten = rewriteRelativeLinks(readmeRaw, `packages/${pkg}`);

  const pkgDir = path.join(PACKAGES_DIR, pkg);
  const { checker, program } = loadPackageProgram(pkgDir);
  const entryAbs = path.join(pkgDir, 'src', 'index.ts');
  const entries = extractExports(program, checker, entryAbs, REPO_ROOT);
  const exportsSection = renderExportsSection(pkg, entries, examples, `packages/${pkg}/src/index.ts`);

  const content = [
    frontmatterFor(pkg),
    '',
    `> Generated by \`site/scripts/gen-api-reference.mjs\` from ${sourceLink(`\`packages/${pkg}/README.md\``, `packages/${pkg}/README.md`)} — do not edit this file directly, it is gitignored output.`,
    '',
    readmeRewritten.trimEnd(),
    '',
    exportsSection,
    '',
  ].join('\n');

  mkdirSync(OUT_DIR, { recursive: true });
  const outPath = path.join(OUT_DIR, `${pkg}.md`);
  writeFileSync(outPath, content, 'utf8');
  const apiMdPath = writePackageApiMd(pkg, readmeRewritten, exportsSection);
  return { apiMdPath, entries, outPath };
}

/** One page per @statebloom/view subpath (`RUNTIME_SUBPATHS`), reusing the same TypeChecker-backed
 * extractor against that subpath's own entry file. Reuses the already-loaded @statebloom/view
 * `ts.Program` (all package files are already rootNames on it; see `ts-extract.mjs`'s
 * `loadPackageProgram`) rather than re-parsing the package a second time per subpath. */
function generateSubpathPage(pkg, subpath, program, checker, examples) {
  const pkgDir = path.join(PACKAGES_DIR, pkg);
  const entryAbs = path.join(pkgDir, subpath.entryRelative);
  const entries = extractExports(program, checker, entryAbs, REPO_ROOT);
  const npmName = `${NPM_PACKAGE_NAME[pkg]}/${subpath.slug}`;

  const content = [
    frontmatterFor(pkg, `/${subpath.slug}`, 3),
    '',
    `> Generated by \`site/scripts/gen-api-reference.mjs\` from ${sourceLink(`\`packages/${pkg}/${subpath.entryRelative}\``, `packages/${pkg}/${subpath.entryRelative}`)} — do not edit this file directly, it is gitignored output.`,
    '',
    `# \`${npmName}\``,
    '',
    subpath.summary,
    '',
    `See the full [\`${NPM_PACKAGE_NAME[pkg]}\` reference](/api/${pkg}/) for the rest of the package; this page is exactly the tree-shakeable subset importable from \`${npmName}\` directly.`,
    '',
    renderExportsSection(`${pkg}/${subpath.slug}`, entries, examples, `packages/${pkg}/${subpath.entryRelative}`),
    '',
  ].join('\n');

  const outDir = path.join(OUT_DIR, pkg);
  mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, `${subpath.slug}.md`);
  writeFileSync(outPath, content, 'utf8');
  return { entries, outPath };
}

// ── Export index for `statebloom-help` ────────────────────────────────────────

const HELP_INDEX_OUT = path.join(PACKAGES_DIR, 'view', 'help-exports.json');

/** The first paragraph of a doc comment, `{@link X}` reduced to `X`, cut at 280 characters on a word
 * boundary: enough for a terminal answer, with the full text one link away. */
function helpSummary(docComment) {
  const paragraph = (docComment ?? '')
    .split(/\n\s*\n/)[0]
    .replace(/\{@link\s+([^\s}]+)[^}]*\}/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (paragraph.length <= 280) return paragraph;
  return `${paragraph.slice(0, 280).replace(/\s+\S*$/, '')}…`;
}

/** One record per exported name per package: `pages` is `[{ entries, importPath, route }]`, the
 * package entry point first, so a symbol also reachable from a subpath keeps its root import path.
 * The doc link targets the heading anchor Astro derives from the entry's `### \`name\`` heading. */
function writeHelpIndex(pages) {
  const seen = new Set();
  const records = [];
  for (const { entries, importPath, route, pkg } of pages) {
    for (const entry of entries) {
      const key = `${pkg}\0${entry.name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const summary = helpSummary(entry.docComment);
      records.push({
        docs: `${SITE_URL}${route}#${githubHeadingSlug(entry.name)}`,
        importPath,
        kind: entry.kind,
        name: entry.name,
        signature: entry.signatureLines.join('\n'),
        summary,
      });
    }
  }
  writeFileSync(HELP_INDEX_OUT, `${JSON.stringify({ exports: records })}\n`, 'utf8');
  return records.length;
}

// ── Tutorial page ────────────────────────────────────────────────────────────

/** The doc's own top-level `# ` heading, used verbatim (backticks stripped, since YAML/HTML do not
 * render markdown emphasis) as this page's frontmatter `title`, so the title cannot drift from the
 * doc either. */
function extractTitle(markdown) {
  const match = markdown.match(/^#\s+(.+)$/m);
  if (!match) fail(`Tutorial doc has no top-level "# " heading to derive a title from`);
  return match[1].replace(/`/g, '').trim();
}

function frontmatterForTutorial(title) {
  const safeTitle = title.replace(/'/g, "''");
  return [
    '---',
    'layout: ../layouts/MarkdownDocsLayout.astro',
    `title: '${safeTitle}'`,
    `description: 'The one-spectrum tutorial — defineView() through controllers to the eject path, rendered from guides/one_spectrum_tutorial.md.'`,
    '---',
  ].join('\n');
}

function generateTutorialPage() {
  const srcPath = path.join(REPO_ROOT, TUTORIAL_SRC_REPO_RELATIVE);
  if (!existsSync(srcPath)) fail(`Tutorial source not found: ${srcPath}`);
  const raw = readFileSync(srcPath, 'utf8');
  const rewritten = rewriteRelativeLinks(raw, 'guides');
  const title = extractTitle(raw);

  const content = [
    frontmatterForTutorial(title),
    '',
    `> Generated by \`site/scripts/gen-api-reference.mjs\` from ${sourceLink(`\`${TUTORIAL_SRC_REPO_RELATIVE}\``, TUTORIAL_SRC_REPO_RELATIVE)} — do not edit this file directly, it is gitignored output.`,
    '',
    rewritten.trimEnd(),
    '',
  ].join('\n');

  writeFileSync(TUTORIAL_OUT, content, 'utf8');
  return { outPath: TUTORIAL_OUT, title };
}

// ── Main ──────────────────────────────────────────────────────────────────

const examples = collectExamples(REPO_ROOT, fail);

// src/pages/api/ is this script's output alone (gitignored): clear it so a page for a package that
// was renamed or dropped from PACKAGES never ships from a stale earlier run.
rmSync(OUT_DIR, { force: true, recursive: true });

const summary = [];
for (const pkg of PACKAGES) {
  const { apiMdPath, entries, outPath } = generatePackagePage(pkg, examples);
  summary.push({ apiMdPath, count: entries.length, entries, outPath, pkg });
}

console.log('OK Generated API reference pages:');
for (const { apiMdPath, count, outPath } of summary) {
  console.log(`   ${path.relative(SITE_ROOT, outPath)}  (${count} exports)`);
  console.log(`   ${path.relative(REPO_ROOT, apiMdPath)}  (tarball-bundled copy)`);
}

// View subpaths, reusing view's already-loaded Program.
const { checker: runtimeChecker, program: runtimeProgram } = loadPackageProgram(
  path.join(PACKAGES_DIR, 'view')
);
console.log('OK Generated @statebloom/view subpath pages:');
const helpPages = summary.map(({ entries, pkg }) => ({
  entries,
  importPath: NPM_PACKAGE_NAME[pkg],
  pkg,
  route: `/api/${pkg}/`,
}));
for (const subpath of RUNTIME_SUBPATHS) {
  const { entries, outPath } = generateSubpathPage(
    'view',
    subpath,
    runtimeProgram,
    runtimeChecker,
    examples
  );
  console.log(`   ${path.relative(SITE_ROOT, outPath)}  (${entries.length} exports)`);
  helpPages.push({
    entries,
    importPath: `${NPM_PACKAGE_NAME.view}/${subpath.slug}`,
    pkg: 'view',
    route: `/api/view/${subpath.slug}/`,
  });
}

const helpCount = writeHelpIndex(helpPages);
console.log('OK Generated statebloom-help export index:');
console.log(`   ${path.relative(REPO_ROOT, HELP_INDEX_OUT)}  (${helpCount} exports)`);

const tutorial = generateTutorialPage();
console.log('OK Generated tutorial page:');
console.log(`   ${path.relative(SITE_ROOT, tutorial.outPath)}  ("${tutorial.title}")`);

// Enforce the documentation-coverage / broken-link policy stated in this file's header and in
// src/pages/api-reference.astro. Reported together (not one at a time) so a contributor sees the
// full scope of what needs fixing in one run.
if (missingDocs.length > 0 || brokenLinks.length > 0) {
  console.error('');
  if (missingDocs.length > 0) {
    console.error(`FAIL ${missingDocs.length} exported symbol(s) have no doc comment (declaration JSDoc, barrel comment, or AC4 module-header entry):`);
    for (const m of missingDocs) console.error(`   - [${m.file}] ${m.key}`);
  }
  if (brokenLinks.length > 0) {
    console.error(`FAIL ${brokenLinks.length} relative link(s) resolve to neither an in-site route nor a real repo path:`);
    for (const b of brokenLinks) console.error(`   - "${b.text}" -> ${b.resolved} (from ${b.sourceContext})`);
  }
  fail(
    'gen:api failed its documentation-coverage / broken-link policy. Add a doc comment to ' +
      'each symbol above (or, for a genuinely pre-existing gap outside this change, add it to ' +
      'KNOWN_UNDOCUMENTED_EXPORTS in gen-api-reference.mjs with a reason), and fix each broken link at ' +
      'its source file.'
  );
}
