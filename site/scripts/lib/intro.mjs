// intro.mjs: what StateBloom's entry docs say first, stated once.
//
// `DEFINITION` is the one sentence that says what StateBloom is. Six places print it:
//   - rendered from this module: the docs home page (src/pages/index.astro), the Getting Started
//     opener (src/pages/getting-started.astro) and the default page description
//     (src/layouts/DocsLayout.astro);
//   - stamped into a `<!-- generated:definition -->` region by scripts/gen-statebloom-intro.mjs:
//     the repository README.md, site/public/llms.txt and packages/view/README.md.
// `node scripts/check-statebloom-generated.mjs` fails when a stamped copy differs or one of the
// three pages stops rendering `DEFINITION`. Change the wording here, then run it with `--write`.
//
// The other helpers turn tested files into the home page's code sample and its SB201 exchange, so
// the home page and the README (which follows the home page's order) print the same text:
//   - the counter: the `defineView` docgen-example block of examples/devtools-demo/src/hello-counter.ts
//     (hello-counter.test.ts exercises it), extracted by ./doc-examples.mjs;
//   - the exchange: that counter's template line with the call removed, what it throws and what
//     `statebloom-help SB201` prints (both captured by packages/view/src/sb201-exchange.test.ts into
//     packages/view/src/__fixtures__/), and the counter's own line as the correction.
import { exampleFromText } from './doc-examples.mjs';

export const DEFINITION =
  'StateBloom is a frontend runtime and component library built on standard custom elements and signals, with a local-first data store.';

/** Repository-relative sources the intro reads. */
export const COUNTER_SOURCE = 'examples/devtools-demo/src/hello-counter.ts';
export const SB201_THROWN_FIXTURE = 'packages/view/src/__fixtures__/sb201-thrown.txt';
export const SB201_HELP_FIXTURE = 'packages/view/src/__fixtures__/sb201-help.txt';
export const SIZE_BUDGET = 'packages/view/size-budget.json';

/** The counter sample: the `defineView` block of hello-counter.ts, given that file's text. */
export function counterSample(counterSource) {
  return exampleFromText(counterSource, COUNTER_SOURCE, 'defineView');
}

/**
 * The SB201 exchange: `{ wrong, thrown, help, corrected }`. `corrected` is the one line of the
 * counter sample that reads `${count()}`, `wrong` is the same line reading `${count}`, and `thrown`
 * and `help` are the captured fixtures' text.
 */
export function sb201Exchange(sample, thrownFixture, helpFixture) {
  const lines = sample.split('\n').filter((line) => line.includes('${count()}'));
  if (lines.length !== 1) {
    throw new Error(
      `${COUNTER_SOURCE}: expected one line reading \`\${count()}\` in the counter sample, found ${lines.length}.`
    );
  }
  const corrected = lines[0].trim();
  return {
    corrected,
    help: helpFixture.trimEnd(),
    thrown: thrownFixture.trimEnd(),
    wrong: corrected.replace('${count()}', '${count}'),
  };
}

/** The `@statebloom/view/view` gzip budget, in bytes, formatted (`15,850`), given size-budget.json. */
export function viewEntryBudget(sizeBudget) {
  return sizeBudget.entries['./view'].toLocaleString('en-US');
}
