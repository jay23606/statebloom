// The "hello world" component authored with `defineView` — a trivial click counter: one file, one
// `defineView` call, state and its handler colocated in the template. No custom-element class body, no
// `mount*` controller, no configuration setter. It behaves exactly like StateBloom's own
// demonstration component, `@statebloom/view`'s `hello-view.ts`.
//
// Exposed as a function rather than registered at module load so this file stays side-effect-free —
// the "explicit register over module side-effect" guidance applied to the demo itself. A consumer
// (or the test) calls `defineHelloCounter()` to register it.
import { defineView, html, signal } from '@statebloom/view';

/** Default tag the demo counter registers under (StateBloom's default `sb-*` prefix). */
export const HELLO_COUNTER_TAG = 'sb-hello-counter';

/** Register the demonstration counter and return its generated class. Call it once per tag: `defineView` builds a new class on every call, so a second call for the same tag is a registration collision (SB102). */
export function defineHelloCounter(tag: string = HELLO_COUNTER_TAG): CustomElementConstructor {
  return defineView({
    tag,
    state: () => ({ count: signal(0) }),
    template: ({ count }) => html`
      <button type="button" @click=${() => count.set(count() + 1)}>count is ${count()}</button>
    `,
  });
}

// Tells TypeScript and the template diagnostics (`npm run lint`, and your editor) that
// `<sb-hello-counter>` exists. Without it, a template that renders `<sb-hello-counter>` is flagged
// as an unknown tag, because the element is created by a `defineView` call rather than a class the
// tooling can see. Keep it next to the `defineX()` it describes: a template using the tag must then
// import this module, which is the same module whose `defineHelloCounter()` registers it.
//
// It records the default tag. Register under another tag (`defineHelloCounter('my-counter')`) and
// declare that tag too. This element has no `props`, `properties` or events, so plain `HTMLElement`
// is its whole surface; an element with inputs or events maps to an interface naming them — see
// README.md, "Editor setup and template diagnostics".
declare global {
  interface HTMLElementTagNameMap {
    'sb-hello-counter': HTMLElement;
  }
}
