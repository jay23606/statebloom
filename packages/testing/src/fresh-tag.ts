// Registry-safe unique tag generator. The CustomElementRegistry can never unregister a
// tag once `customElements.define` claims it, so any test suite that calls `defineView`/
// `customElements.define` more than once needs a fresh, never-before-used tag per call — this is
// the one piece of "registry hygiene" every owned-element adopter independently rediscovers.
let counter = 0;

/**
 * Returns a new, never-before-returned tag name: `${prefix}-1`, `${prefix}-2`, … A module-level
 * counter that skips tags already in `customElements`, so repeated calls never collide, even across
 * `vi.resetModules()`. `prefix` defaults to `'sb-test'`. Typed as a custom-element name, so the result
 * passes straight to `defineView({ tag })` and `defineElement()`.
 */
export function freshTag(prefix = 'sb-test'): `${string}-${string}` {
  let tag: `${string}-${string}`;
  do {
    counter += 1;
    tag = `${prefix}-${counter}`;
    // The registry outlives module state (`vi.resetModules()` restarts `counter`), so skip claimed tags.
  } while (typeof customElements !== 'undefined' && customElements.get(tag) !== undefined);
  return tag;
}
