// how-do-i.mjs: the "How do I…?" rows, stated once.
//
// A row says what an adopter needs, the guide that teaches it, a worked example and the export to
// use. Two places print the rows, so they cannot disagree:
//   - the "How do I…?" page (src/pages/how-do-i.astro) renders `HOW_DO_I` itself;
//   - the table under "What the framework handles for you" in both StateBloom skill copies
//     (packages/view/skills/statebloom/SKILL.md and the scaffold template's copy) is stamped from it
//     into a `<!-- generated:how-do-i -->` region by scripts/gen-statebloom-how-do-i.mjs.
// `node scripts/check-statebloom-generated.mjs` fails when a skill copy's table differs from the
// rows or when the page stops rendering them. Edit a row here, then run it with `--write`.
//
// A link is checked by site/scripts/lib/link-check.mjs: a `guide` path must be a page (and an
// anchor) of this site, and an example must be a file or directory of the repository.
import { PUBLIC_REPO } from './public-repo.mjs';
import { SITE_URL } from './site-url.mjs';

/**
 * @typedef {object} HowDoIRow
 * @property {string} need        what the adopter needs, in their words
 * @property {{ title: string, path: string }} guide  the page that teaches it; `path` is a site path with an optional `#anchor`
 * @property {{ label: string, repoPath: string, tree?: boolean } | null} example  a repository file (`repoPath` may end in `#anchor`) or, with `tree`, a directory; `null` when the guide holds the example
 * @property {string[]} exports   export names, in the order to read them
 * @property {string} from        the import path they come from
 */

/** @type {HowDoIRow[]} */
export const HOW_DO_I = [
  {
    need: 'Local reactive state',
    guide: { title: 'Signals', path: '/concepts/#signals' },
    example: { label: 'hello-counter.ts', repoPath: 'packages/create-statebloom/template/src/hello-counter.ts' },
    exports: ['signal'],
    from: '@statebloom/view',
  },
  {
    need: 'Values derived from other state',
    guide: { title: 'Computed values', path: '/concepts/#computed' },
    example: { label: 'todo-store.ts', repoPath: 'packages/create-statebloom/template/src/todo-store.ts' },
    exports: ['computed'],
    from: '@statebloom/view',
  },
  {
    need: 'Side effects and their cleanup',
    guide: { title: 'Effects & cleanup', path: '/concepts/#effects' },
    example: { label: 'member-picker-stage3.ts', repoPath: 'examples/devtools-demo/src/member-picker-stage3.ts' },
    exports: ['effect'],
    from: '@statebloom/view',
  },
  {
    need: 'A component with typed attributes, properties and events',
    guide: { title: 'Component inputs & outputs', path: '/concepts/#inputs' },
    example: { label: 'hello-counter.ts', repoPath: 'packages/create-statebloom/template/src/hello-counter.ts' },
    exports: ['defineView'],
    from: '@statebloom/view',
  },
  {
    need: "A list that keeps each row's identity",
    guide: { title: 'Rendering lists: .map() vs. keyedRepeat', path: '/getting-started/#lists' },
    example: null,
    exports: ['keyedRepeat'],
    from: '@statebloom/view',
  },
  {
    need: 'Conditional classes',
    guide: { title: 'Dynamic classes: cx', path: '/getting-started/#classes' },
    example: null,
    exports: ['cx'],
    from: '@statebloom/view',
  },
  {
    need: 'A value shared with descendants',
    guide: { title: 'Context', path: '/concepts/#context' },
    example: null,
    exports: ['createContext'],
    from: '@statebloom/view',
  },
  {
    need: 'Reusable behavior tied to an element lifecycle',
    guide: { title: 'Lifecycle & controllers', path: '/concepts/#lifecycle' },
    example: { label: 'member-picker-stage3.ts', repoPath: 'examples/devtools-demo/src/member-picker-stage3.ts' },
    exports: ['MountHost'],
    from: '@statebloom/view',
  },
  {
    need: 'Form fields with labels, validation and errors',
    guide: { title: 'Forms', path: '/concepts/#forms' },
    example: null,
    exports: ['field'],
    from: '@statebloom/view/forms',
  },
  {
    need: 'Routing, and focus, title and announcement on navigation',
    guide: { title: 'Routing boundaries', path: '/concepts/#routing' },
    example: { label: 'router-demo', repoPath: 'examples/router-demo', tree: true },
    exports: ['matchRoutes', 'currentMatch', 'createRouteTransition'],
    from: '@statebloom/router',
  },
  {
    need: 'Fetching data with cancellation',
    guide: { title: 'Async resources', path: '/concepts/#async' },
    example: null,
    exports: ['createAsyncResource'],
    from: '@statebloom/view',
  },
  {
    need: 'Loading a component on demand',
    guide: { title: 'Async resources', path: '/concepts/#async' },
    example: { label: 'lazy-loading-demo', repoPath: 'examples/lazy-loading-demo', tree: true },
    exports: ['createLazyComponent'],
    from: '@statebloom/view',
  },
  {
    need: 'Announcing a transient message to screen readers',
    guide: { title: 'Announcements', path: '/accessibility/#live-regions' },
    example: { label: 'rename-title.ts', repoPath: 'packages/create-statebloom/template/src/rename-title.ts' },
    exports: ['announce'],
    from: '@statebloom/view',
  },
  {
    need: 'Arrow-key navigation in a list, listbox or toolbar (roving tabindex)',
    guide: { title: 'Keyboard interaction', path: '/accessibility/#keyboard' },
    example: { label: 'member-picker-stage2.ts', repoPath: 'examples/devtools-demo/src/member-picker-stage2.ts' },
    exports: ['RovingTabindexController'],
    from: '@statebloom/view',
  },
  {
    need: 'Keyboard and focus behavior, proven by a test',
    guide: { title: 'Focus entry and return', path: '/accessibility/#focus' },
    example: {
      label: 'rename-title.a11y.test.ts',
      repoPath: 'packages/create-statebloom/template/src/rename-title.a11y.test.ts',
    },
    exports: ['mount'],
    from: '@statebloom/testing',
  },
  {
    need: 'Component tests',
    guide: { title: 'Testing', path: '/concepts/#testing' },
    example: {
      label: 'Worked example (`defineView`)',
      repoPath: 'packages/testing/README.md#worked-example-defineview',
    },
    exports: ['mount', 'settle', 'cleanup'],
    from: '@statebloom/testing',
  },
  {
    need: 'Local-first data with optimistic writes and surfaced conflicts',
    guide: {
      title: 'Conflict policy: the server decides, the client never merges',
      path: '/local-first-sync/#conflicts',
    },
    example: { label: 'todo-store.ts', repoPath: 'packages/create-statebloom/template/src/todo-store.ts' },
    exports: ['createLocalStore'],
    from: '@statebloom/local-first',
  },
  {
    need: 'Escaping untrusted text in templates',
    guide: { title: 'What is escaped', path: '/security/#escaped' },
    example: { label: 'hello-counter.ts', repoPath: 'packages/create-statebloom/template/src/hello-counter.ts' },
    exports: ['html'],
    from: '@statebloom/view',
  },
  {
    need: 'Inspecting signals, renders and store history',
    guide: { title: 'Debugging', path: '/concepts/#debugging' },
    example: { label: 'Setup (one call)', repoPath: 'packages/devtools/README.md#setup-one-call' },
    exports: ['installStatebloomDevtools'],
    from: '@statebloom/devtools',
  },
];

/** The absolute URL of a site path (`/concepts/#signals`). */
export const siteUrl = (path) => `${SITE_URL}${path}`;

/** The public URL of an example: its repository file or directory on `main`. */
export function exampleUrl({ repoPath, tree = false }) {
  return `${PUBLIC_REPO}/${tree ? 'tree' : 'blob'}/main/${repoPath}`;
}

/** A row's example as `{ label, url }`; a row without one points at its guide, which holds it. */
export function exampleLink(row, toUrl = siteUrl) {
  return row.example
    ? { label: row.example.label, url: exampleUrl(row.example) }
    : { label: 'In the guide', url: toUrl(row.guide.path) };
}

/** Markdown of a row's export cell: `` `a`, `b` from `pkg` ``. */
export const exportCell = (row) => `${row.exports.map((name) => `\`${name}\``).join(', ')} from \`${row.from}\``;

const escapeCell = (text) => text.replaceAll('|', String.raw`\|`);

/**
 * The rows as the Markdown table the skill files hold, column-aligned the way Prettier formats a
 * table, so `pnpm fmt:check` leaves the stamped region alone. Links use the public site origin.
 */
export function howDoITable(rows = HOW_DO_I) {
  const header = ['Need', 'Guide', 'Example', 'Export'];
  const body = rows.map((row) => {
    const example = exampleLink(row);
    return [
      escapeCell(row.need),
      `[${escapeCell(row.guide.title)}](${siteUrl(row.guide.path)})`,
      `[${escapeCell(example.label)}](${example.url})`,
      exportCell(row),
    ];
  });
  const widths = header.map((title, column) => Math.max(3, title.length, ...body.map((cells) => cells[column].length)));
  const line = (cells) => `| ${cells.map((cell, column) => cell.padEnd(widths[column])).join(' | ')} |`;
  return [line(header), `| ${widths.map((width) => '-'.repeat(width)).join(' | ')} |`, ...body.map(line)].join('\n');
}
