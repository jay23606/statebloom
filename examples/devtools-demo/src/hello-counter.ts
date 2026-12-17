// The "hello world" component authored with `defineView`: a click counter in one file, one
// top-level `defineView` call, with state and its handler colocated in the template. Importing the
// module registers `<sb-hello-counter>`, the same pattern as the `create-statebloom` scaffold.
//
// The `docgen-example:start`/`:end` pair below is extracted verbatim into the generated API
// reference's `defineView` entry by `site/scripts/lib/doc-examples.mjs`, and is the code sample of
// the docs home page, the Getting Started walkthrough and README.md (`site/scripts/lib/intro.mjs`,
// which also takes its one `${count()}` line as the corrected line of their SB201 exchange). The
// region is printed as is, so it holds no comment about this file or the docs generator. It must
// stay real, working code (hello-counter.test.ts exercises it) so the published example cannot
// drift from the `defineView` contract. Do not remove or rename the markers without updating the
// site's EXAMPLE_SOURCES registry.
// docgen-example:start defineView
import { defineView, html, signal } from '@statebloom/view';

export const HelloCounter = defineView({
  tag: 'sb-hello-counter',
  state: () => ({ count: signal(0) }),
  template: ({ count }) => html`
    <button type="button" @click=${() => count.set(count() + 1)}>count is ${count()}</button>
  `,
});
// docgen-example:end defineView
