// The "hello world" component authored with `defineView`: a click counter in one file, one
// `defineView` call, with state and its handler colocated in the template. No custom-element class
// body, no `mount*` controller, no configuration setter.
//
// Exposed as a function rather than registered at module load so this file stays side-effect-free
// (package.json `sideEffects: false`), following ADR-0006's "explicit register over module
// side-effect" guidance. A consumer (or the test) calls `defineHelloCounter()` to register it.
// The `docgen-example:start`/`:end` pair below is extracted verbatim into the generated API
// reference's `defineView` entry by `site/scripts/lib/doc-examples.mjs`, and is the code sample
// of the docs home page and README.md (`site/scripts/lib/intro.mjs`, which also takes its one
// `${count()}` line as the corrected line of their SB201 exchange). It must stay real, working
// code (hello-counter.test.ts exercises it) so the published example cannot drift from the
// `defineView` contract. Do not remove or rename the markers without updating the site's
// EXAMPLE_SOURCES registry.
// docgen-example:start defineView
import { defineView, html, signal } from '@statebloom/view';

/** Default tag the demo counter registers under (StateBloom's default `sb-*` prefix, ADR-0006 G4). */
export const HELLO_COUNTER_TAG = 'sb-hello-counter';

/** Register the demonstration counter and return its generated class. Call it once per tag: `defineView` builds a new class on every call, so a second call for the same tag is a registration collision (SB102). */
export function defineHelloCounter(
  tag: `${string}-${string}` = HELLO_COUNTER_TAG
): CustomElementConstructor {
  return defineView({
    tag,
    state: () => ({ count: signal(0) }),
    template: ({ count }) => html`
      <button type="button" @click=${() => count.set(count() + 1)}>count is ${count()}</button>
    `,
  });
}
// docgen-example:end defineView
