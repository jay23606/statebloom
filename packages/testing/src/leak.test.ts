// @vitest-environment happy-dom
// No-leaked-work coverage: after cleanup(), a post-teardown external write must not touch
// a disposed element's DOM, and cleanup must not leave dangling listeners/timers behind it. Mirrors
// packages/view/src/define-view.test.ts's own disposal assertion ("disposes its render effect on
// disconnect — a post-removal write does not update the DOM"), reproduced here with a minimal,
// dependency-free stand-in for a signal/effect pair (this package has no @statebloom/view dependency).
import { afterEach, describe, expect, it } from 'vitest';
import { freshTag } from './fresh-tag.js';
import { cleanup, mount } from './mount.js';

afterEach(() => {
  cleanup();
});

/** A minimal external "store": a value plus a set of listeners notified on write — standing in for
 *  a signal, without depending on one. */
function createStore(initial: number) {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next: number): void {
      value = next;
      for (const listener of listeners) listener();
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    get listenerCount(): number {
      return listeners.size;
    },
  };
}

describe('no leaked scheduled work or listeners after cleanup()', () => {
  it("a post-cleanup external write does not touch a disposed element's DOM, and its listener is gone", () => {
    const store = createStore(1);

    const tag = freshTag();
    customElements.define(
      tag,
      class extends HTMLElement {
        #unsubscribe: (() => void) | undefined;
        #render = (): void => {
          this.textContent = String(store.get());
        };
        connectedCallback(): void {
          this.#unsubscribe = store.subscribe(this.#render);
          this.#render();
        }
        disconnectedCallback(): void {
          this.#unsubscribe?.();
          this.#unsubscribe = undefined;
        }
      }
    );

    const handle = mount(tag);
    expect(handle.el.textContent).toBe('1');
    expect(store.listenerCount).toBe(1);

    cleanup();
    expect(store.listenerCount).toBe(0); // disconnectedCallback fired — no leaked subscription

    store.set(999); // a write reaching a listener that no longer exists
    expect(handle.el.textContent).toBe('1'); // frozen at last render — the disposed element never updates
  });

  it('cleanup() clears its own fixture-tracking set — repeated cleanup() calls do not re-visit stale entries', () => {
    const tag = freshTag();
    let disconnectCount = 0;
    customElements.define(
      tag,
      class extends HTMLElement {
        disconnectedCallback(): void {
          disconnectCount += 1;
        }
      }
    );
    mount(tag);
    mount(tag);
    cleanup();
    expect(disconnectCount).toBe(2);

    cleanup(); // nothing left to tear down
    expect(disconnectCount).toBe(2); // unchanged — no double-disconnect of already-removed fixtures
  });
});
