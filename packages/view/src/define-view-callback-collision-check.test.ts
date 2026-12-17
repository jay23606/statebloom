// @vitest-environment happy-dom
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
import { defineView, eventType, type ViewEvents } from './define-view.js';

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
  it('fires on the React/Svelte derivation: a CountChange listener with onCountChange at default', async () => {
    const tag = defineCallbackView();
    const element = document.createElement(tag);
    element.addEventListener('CountChange', () => {});
    document.body.append(element);
    await settle();

    expect(cap.events).toHaveLength(1);
    const message = String(cap.events[0]?.message);
    expect(message).toContain(`<${tag}>`);
    expect(message).toContain('`onCountChange`');
    expect(message).toContain('"CountChange"');
    expect(message).toContain('React 19 and Svelte 5');
    expect(message).toContain('el.onCountChange = fn');
  });

  it('fires on the Vue derivation: a count-change listener with onCountChange at default', async () => {
    const tag = defineCallbackView();
    const element = document.createElement(tag);
    element.addEventListener('count-change', () => {});
    await settle();

    expect(cap.events).toHaveLength(1);
    const message = String(cap.events[0]?.message);
    expect(message).toContain(`<${tag}>`);
    expect(message).toContain('"count-change"');
    expect(message).toContain('Vue 3');
    expect(message).toContain('.onCountChange="fn"');
  });

  it('fires on the Solid derivation: a countchange listener with onCountChange at default', async () => {
    const tag = defineCallbackView();
    const element = document.createElement(tag);
    element.addEventListener('countchange', () => {});
    await settle();

    expect(cap.events).toHaveLength(1);
    const message = String(cap.events[0]?.message);
    expect(message).toContain('"countchange"');
    expect(message).toContain('Solid derives');
    expect(message).toContain('prop:onCountChange={fn}');
  });

  it('merges two hosts deriving the same name into one warning', async () => {
    const tag = freshTag();
    defineView({
      properties: { onChange: NO_CALLBACK },
      state: () => ({}),
      tag,
      template: () => html``,
    });
    document.createElement(tag).addEventListener('change', () => {});
    await settle();

    expect(cap.events).toHaveLength(1);
    const message = String(cap.events[0]?.message);
    expect(message).toContain('Vue 3 and Solid derive "change"');
    expect(message).toContain('Vue:');
    expect(message).toContain('Solid:');
  });

  it('stays silent on a correctly-wired callback-prop, even with a derived-name listener present', async () => {
    const tag = defineCallbackView();
    const element = document.createElement(tag);
    Reflect.set(element, 'onCountChange', () => {});
    element.addEventListener('CountChange', () => {});
    element.addEventListener('count-change', () => {});
    await settle();

    expect(cap.events).toHaveLength(0);
  });

  it('stays silent when the callback is unconfigured and nothing listened for a derived name', async () => {
    const tag = defineCallbackView();
    const element = document.createElement(tag);
    // A listener for an unrelated name, and the callback left at its default — the ordinary
    // "optional callback nobody wired" element.
    element.addEventListener('click', () => {});
    document.body.append(element);
    await settle();

    expect(Reflect.get(element, 'onCountChange')).toBeNull();
    expect(cap.events).toHaveLength(0);
  });

  it('stays silent when the property is written in the same synchronous patch as the listener', async () => {
    const tag = defineCallbackView();
    const element = document.createElement(tag);
    element.addEventListener('count-change', () => {});
    Reflect.set(element, 'onCountChange', () => {});
    await settle();

    expect(cap.events).toHaveLength(0);
  });

  it('treats a declared event under the derived name as a legitimate subscription', async () => {
    const tag = defineCallbackView({ 'count-change': eventType() });
    const element = document.createElement(tag);
    element.addEventListener('count-change', () => {});
    await settle();
    expect(cap.events).toHaveLength(0);

    // The undeclared derivation is still a lost callback, and the fix names it.
    element.addEventListener('CountChange', () => {});
    await settle();
    expect(cap.events).toHaveLength(1);
    expect(String(cap.events[0]?.message)).toContain('"CountChange"');
  });

  it('warns once per definition, property and derived name — not once per element', async () => {
    const tag = defineCallbackView();
    for (let index = 0; index < 3; index += 1) {
      document.createElement(tag).addEventListener('CountChange', () => {});
    }
    await settle();
    expect(cap.events).toHaveLength(1);

    document.createElement(tag).addEventListener('count-change', () => {});
    await settle();
    expect(cap.events).toHaveLength(2);
  });

  it('ignores properties that are not callback-properties', async () => {
    const tag = freshTag();
    defineView({
      // `onboarding` is not `on<Uppercase>`; `onTheme` has a non-callback default.
      properties: { onboarding: false, onTheme: 'light' },
      state: () => ({}),
      tag,
      template: () => html``,
    });
    const element = document.createElement(tag);
    element.addEventListener('boarding', () => {});
    element.addEventListener('Theme', () => {});
    element.addEventListener('theme', () => {});
    await settle();
    expect(cap.events).toHaveLength(0);
  });

  it('leaves listener registration itself untouched', async () => {
    const tag = defineCallbackView();
    const element = document.createElement(tag);
    const heard: string[] = [];
    element.addEventListener('CountChange', (event) => heard.push(event.type));
    element.dispatchEvent(new Event('CountChange'));
    await settle();

    expect(heard).toEqual(['CountChange']);
  });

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
