/** @vitest-environment jsdom */
// The one-handle invariant for a `defineView` element's `ElementInternals`.
//
// Why this file is separate from `define-view.test.ts`: that suite runs under happy-dom, which
// implements no `attachInternals()`. Under happy-dom every attach path resolves to `null`, so an
// element that attaches a second handle looks identical to one that shares the first; the bug this
// file catches is invisible there, and a happy-dom test asserting it would pass vacuously. jsdom 29
// implements `attachInternals()`, including the spec's "at most once per element" rule, so the
// invariant is observable here.
//
// What jsdom cannot prove: `ElementInternals.states` is absent in jsdom 29, so nothing here asserts
// that `:state()` matches. That half is asserted in a real engine by the "custom states" suite in
// `gallery-open-state.spec.ts`, and the writer's own record is
// covered by `custom-states.test.ts`. This file asserts only the handle's identity and arity.
//
// The contract: `host.cssStates` and `host.ariaDefaults` both need the element's
// `ElementInternals`. `attachInternals()` may be called at most once per element and throws on the
// second call, so exactly one of them owns the handle and the other borrows it (the same ownership
// split `CompoundHostElement` uses for this pair). A CSS-state writer that called
// `this.attachInternals()` itself would pass every happy-dom test and then throw
// `NotSupportedError` in every real browser as soon as both are used on one element.
import { afterEach, describe, expect, it } from 'vitest';
import { html } from 'lit-html';
import { defineView } from './define-view.js';
import { AriaDefaults } from './aria-defaults.js';

let counter = 0;
const freshTag = (): string => `sb-internals-view-${(counter += 1)}`;

afterEach(() => {
  document.body.replaceChildren();
});

/**
 * Wraps jsdom's real `attachInternals` so a test can count calls and capture the handles handed out,
 * while keeping the platform's own "at most once" enforcement intact. It delegates rather than
 * stubbing, because a stub that hands back a fresh object every time would remove the rule under
 * test.
 */
function withAttachInternalsSpy(
  run: (spy: { readonly calls: () => number; readonly handles: () => ElementInternals[] }) => void
): void {
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'attachInternals');
  if (original === undefined) throw new Error('this environment implements no attachInternals()');
  const native = HTMLElement.prototype.attachInternals;
  const handles: ElementInternals[] = [];
  Object.defineProperty(HTMLElement.prototype, 'attachInternals', {
    configurable: true,
    writable: true,
    value(this: HTMLElement): ElementInternals {
      const internals = native.call(this);
      handles.push(internals);
      return internals;
    },
  });
  try {
    run({ calls: () => handles.length, handles: () => handles });
  } finally {
    Object.defineProperty(HTMLElement.prototype, 'attachInternals', original);
  }
}

describe('defineView ElementInternals ownership', () => {
  // The control. Everything below asserts "attached exactly once"; that assertion is only meaningful
  // if a second attach fails in this environment. Assert that directly, so a jsdom that stopped
  // enforcing the rule turns this file red instead of leaving it passing for nothing.
  it('jsdom really does reject a second attachInternals() on the same element', () => {
    const tag = freshTag();
    defineView({ tag, state: () => ({}), template: () => html`<i></i>` });
    const el = document.createElement(tag);
    document.body.append(el);
    expect(() => el.attachInternals()).not.toThrow();
    expect(() => el.attachInternals()).toThrow();
  });

  // Both orders, and each asserts that `state()` ran to completion rather than merely that nothing
  // was seen to throw. The distinction matters: a throw inside `connectedCallback` is a
  // custom-element reaction, which the DOM reports to the global error handler instead of
  // propagating to the `append()` that triggered it. An implementation that attached twice would,
  // in the ariaDefaults-first order, leave `spy.calls()` at 1 (the second attach throws before the
  // spy records it) while `state()` died halfway through, and a throw-only assertion would still
  // pass. The completion flag and the rendered-template check close that gap.
  it('shares one handle when cssStates is written before ariaDefaults is read', () => {
    withAttachInternalsSpy((spy) => {
      const tag = freshTag();
      let hostAria: AriaDefaults | undefined;
      let stateCompleted = false;
      defineView({
        tag,
        cssStates: { open: false },
        state: (_inputs, host) => {
          host.cssStates.set('open', true);
          hostAria = host.ariaDefaults;
          hostAria.set('role', 'group');
          stateCompleted = true;
          return {};
        },
        template: () => html`<i></i>`,
      });
      const el = document.createElement(tag);
      document.body.append(el);
      expect(stateCompleted).toBe(true);
      expect(el.querySelector('i')).not.toBeNull();
      expect(spy.calls()).toBe(1);
      expect(hostAria?.internals).toBe(spy.handles()[0]);
      // The ARIA default really did land, i.e. the shared handle is a working one.
      expect(el.getAttribute('role')).toBe('group');
    });
  });

  it('shares one handle when ariaDefaults is read before cssStates is written', () => {
    withAttachInternalsSpy((spy) => {
      const tag = freshTag();
      let hostAria: AriaDefaults | undefined;
      let stateCompleted = false;
      defineView({
        tag,
        cssStates: { open: false },
        state: (_inputs, host) => {
          hostAria = host.ariaDefaults;
          hostAria.set('role', 'group');
          host.cssStates.set('open', true);
          stateCompleted = true;
          return {};
        },
        template: () => html`<i></i>`,
      });
      const el = document.createElement(tag);
      document.body.append(el);
      expect(stateCompleted).toBe(true);
      expect(el.querySelector('i')).not.toBeNull();
      expect(spy.calls()).toBe(1);
      expect(hostAria?.internals).toBe(spy.handles()[0]);
      expect(el.getAttribute('role')).toBe('group');
    });
  });

  it('attaches exactly one handle for a declared initial state applied at construction', () => {
    withAttachInternalsSpy((spy) => {
      const tag = freshTag();
      let hostAria: AriaDefaults | undefined;
      let stateCompleted = false;
      defineView({
        tag,
        // `busy: true` is applied in the constructor, i.e. the handle is attached before `state()`
        // runs: the earliest possible attach, and the one most likely to collide.
        cssStates: { busy: true },
        state: (_inputs, host) => {
          hostAria = host.ariaDefaults;
          hostAria.set('aria-disabled', 'true');
          stateCompleted = true;
          return {};
        },
        template: () => html`<i></i>`,
      });
      const el = document.createElement(tag);
      document.body.append(el);
      expect(stateCompleted).toBe(true);
      expect(spy.calls()).toBe(1);
      expect(hostAria?.internals).toBe(spy.handles()[0]);
      expect(el.getAttribute('aria-disabled')).toBe('true');
    });
  });

  it('attaches nothing at all for a definition that touches neither writer', () => {
    withAttachInternalsSpy((spy) => {
      const tag = freshTag();
      defineView({
        tag,
        props: { label: 'a' },
        state: () => ({}),
        template: (_state, inputs) => html`<span>${inputs.label()}</span>`,
      });
      const el = document.createElement(tag) as HTMLElement & { label: string };
      document.body.append(el);
      el.label = 'b';
      el.remove();
      expect(spy.calls()).toBe(0);
    });
  });

  it('rejects an input named ariaDefaults, which the shared handle owner owns', () => {
    expect(() =>
      defineView({
        tag: freshTag(),
        props: { ariaDefaults: '' },
        state: () => ({}),
        template: () => html`<i></i>`,
      })
    ).toThrow(/collides with a reserved/);
  });
});
