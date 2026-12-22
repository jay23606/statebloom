// @vitest-environment happy-dom
// Node only: these switch `NODE_ENV` at run time, which a browser bundle has fixed at build time.
// The dev-only callback-prop interception diagnostic, through the real `defineView`.
//
// The cases the acceptance criteria name, each against the same kind of definition (a
// `properties` callback `onCountChange` with a `null` default):
//   - Fires on the collision, for every host derivation: `CountChange` (React 19, Svelte 5, and
//     Angular's suggested `(CountChange)`), `count-change` (Vue 3) and `countchange` (Solid),
//     naming the element, the property, the derived name and the fix.
//   - Silent on a correctly wired callback-prop (the property was assigned).
//   - Silent on a callback nobody configured and nobody listened for (the common optional case).
// Plus the exclusions: a declared event under the derived name is a legitimate subscription, a
// property written in the same synchronous patch is not a loss, a production build installs
// nothing, and one definition warns once per (property, name).
//
// The listeners here are synthetic on purpose: this file pins the rule. Whether the
// instrumentation sees each real host's registration path is a separate claim, proven by
// `examples/framework-interop-conformance`'s `callback-prop-interception-diagnostic-3651` case,
// which drives the collision through React, Vue, Svelte, Solid and Angular themselves.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { freshTag as statebloomFreshTag } from '@statebloom/testing';
import { html } from 'lit-html';
import { capture } from './diagnostics.js';
import { defineView, type ViewEvents } from './define-view.js';

const freshTag = (): `${string}-${string}` => statebloomFreshTag('sb-test-callback-collision');

const NO_CALLBACK: ((value: number) => void) | null = null;

/** A fresh definition with one callback-property and, optionally, declared events. */
function defineCallbackView(events: ViewEvents = {}): string {
  const tag = freshTag();
  defineView({
    events,
    properties: { label: 'unset', onCountChange: NO_CALLBACK },
    state: () => ({}),
    tag,
    template: () => html`<p>fixture</p>`,
  });
  return tag;
}

/** Lets the diagnostic's one-microtask deferral run. */
async function settle(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

let cap: ReturnType<typeof capture>;

beforeEach(() => {
  cap = capture();
});

afterEach(() => {
  cap.stop();
  document.body.replaceChildren();
});

describe('callback-prop interception diagnostic', () => {
  it('installs nothing in a production build', async () => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    let tag: string;
    try {
      tag = defineCallbackView();
    } finally {
      process.env.NODE_ENV = previous;
    }
    const element = document.createElement(tag);
    expect(
      Object.prototype.hasOwnProperty.call(Object.getPrototypeOf(element), 'addEventListener')
    ).toBe(false);
    element.addEventListener('CountChange', () => {});
    await settle();

    expect(cap.events).toHaveLength(0);
  });
});
