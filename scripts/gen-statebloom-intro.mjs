#!/usr/bin/env node
// scripts/gen-statebloom-intro.mjs: keep the definition of StateBloom, and the README's copy of the
// docs home page's examples, identical to their sources (site/scripts/lib/intro.mjs says which).
//
// It stamps these `<!-- generated:NAME -->…<!-- /generated:NAME -->` regions:
//   - `definition`, the one-sentence definition (`DEFINITION`), into README.md,
//     site/public/llms.txt and packages/view/README.md;
//   - in README.md only, which follows the home page's order: `counter-sample` (the counter from
//     examples/devtools-demo/src/hello-counter.ts), the SB201 exchange (`sb201-wrong`,
//     `sb201-thrown`, `sb201-help`, `sb201-corrected`, from the fixtures
//     packages/view/src/sb201-exchange.node.test.ts captures) and `view-entry-budget` (the `./view` entry
//     of packages/view/size-budget.json).
// It also stamps the copyright notice (`COPYRIGHT_MARKDOWN`, site/scripts/lib/copyright.mjs) into the
// `copyright` region at the end of site/public/llms.txt.
// The home page (site/src/pages/index.astro: its title and opening paragraph) and the Getting Started
// opener render `DEFINITION` from the module itself, so they cannot hold another wording; this
// script fails when one of them no longer imports and uses it.
//
// `node scripts/check-statebloom-generated.mjs` runs this and fails when a stamped file changed;
// `--write` (or running this script) restamps them.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  COUNTER_SOURCE,
  counterSample,
  DEFINITION,
  SB201_HELP_FIXTURE,
  SB201_THROWN_FIXTURE,
  sb201Exchange,
  SIZE_BUDGET,
  viewEntryBudget,
} from '../site/scripts/lib/intro.mjs';
import { COPYRIGHT_MARKDOWN } from '../site/scripts/lib/copyright.mjs';
import { parseCliArgsOrExit } from './lib/cli-args.mjs';
import { isEntryPoint } from './lib/entry-point.mjs';
import { stampRegions } from './lib/statebloom-generated.mjs';

/** Tracked files this generator stamps, relative to the repository root. */
export const INTRO_ARTIFACTS = ['README.md', 'site/public/llms.txt', 'packages/view/README.md'];

/** Pages that render `DEFINITION` by importing site/scripts/lib/intro.mjs. */
export const DEFINITION_PAGES = [
  'site/src/pages/index.astro',
  'site/src/pages/getting-started.astro',
];

const IMPORTS_DEFINITION =
  /import\s*\{[^}]*\bDEFINITION\b[^}]*\}\s*from\s*'(?:\.\.\/)+scripts\/lib\/intro\.mjs';/;

// A Markdown region holds whole blocks: its marker comments sit on their own lines, separated from the
// content by blank lines, so each marker is an HTML block of its own and the content renders as an
// ordinary paragraph or code block.
const block = (markdown) => `\n\n${markdown}\n\n`;
const fenced = (lang, code) => block(`\`\`\`${lang}\n${code}\n\`\`\``);

/** Fails when a page in `DEFINITION_PAGES` does not import `DEFINITION` and use it after the import. */
export function checkDefinitionPages({ root }) {
  const missing = DEFINITION_PAGES.filter((rel) => {
    const text = readFileSync(join(root, rel), 'utf8');
    const match = IMPORTS_DEFINITION.exec(text);
    return match === null || !text.slice(match.index + match[0].length).includes('DEFINITION');
  });
  if (missing.length > 0) {
    throw new Error(
      `${missing.join(', ')} must render \`DEFINITION\` imported from site/scripts/lib/intro.mjs, ` +
        'not their own wording of what StateBloom is.'
    );
  }
}

/** Stamp every `INTRO_ARTIFACTS` file under `root`, after checking `DEFINITION_PAGES`. */
export function generateIntro({ root }) {
  checkDefinitionPages({ root });
  const read = (rel) => readFileSync(join(root, rel), 'utf8');
  const sample = counterSample(read(COUNTER_SOURCE));
  const exchange = sb201Exchange(sample, read(SB201_THROWN_FIXTURE), read(SB201_HELP_FIXTURE));
  const values = {
    'README.md': {
      definition: block(DEFINITION),
      'counter-sample': fenced('ts', sample),
      'sb201-wrong': fenced('text', exchange.wrong),
      'sb201-thrown': fenced('text', exchange.thrown),
      'sb201-help': fenced('text', exchange.help),
      'sb201-corrected': fenced('text', exchange.corrected),
      'view-entry-budget': viewEntryBudget(JSON.parse(read(SIZE_BUDGET))),
    },
    'site/public/llms.txt': { definition: DEFINITION, copyright: COPYRIGHT_MARKDOWN },
    'packages/view/README.md': { definition: block(DEFINITION) },
  };
  for (const rel of INTRO_ARTIFACTS) {
    const before = read(rel);
    const after = stampRegions(before, values[rel], rel);
    if (after !== before) writeFileSync(join(root, rel), after, 'utf8');
  }
}

if (isEntryPoint(import.meta.url)) {
  parseCliArgsOrExit({}, { usage: 'Usage: node scripts/gen-statebloom-intro.mjs' });
  generateIntro({ root: join(dirname(fileURLToPath(import.meta.url)), '..') });
  console.error(`[gen-statebloom-intro] stamped ${INTRO_ARTIFACTS.join(', ')}`);
}
