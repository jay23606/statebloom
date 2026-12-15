// @vitest-environment happy-dom
// `defineView` returns a constructor typed from its definition: declared `props`/`properties` are
// typed properties of an instance, and a declared event's `detail` is typed in `addEventListener`.
// The type assertions are enforced by `tsc` (this package's tsconfig covers `src/**/*`, test files
// included): with an erased `CustomElementConstructor` return type, `el.label` and `event.detail`
// would be TS2339 and every `@ts-expect-error` below would be unused (TS2578). The runtime
// assertions keep the file a real test that exercises the same element.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, freshTag, mountElement } from '@statebloom/testing';
import { html } from 'lit-html';
import { defineView, eventType } from './define-view.js';
import type { DefinedViewConstructor, ElementOf } from './index.js';

afterEach(() => {
  cleanup();
});

/** Compile-time equality: resolves to `true` only when `A` and `B` are mutually assignable. */
type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

describe('defineView — the returned class is typed from the definition', () => {
  it('types declared inputs and event details on the element', () => {
    const Card = defineView({
      tag: freshTag('sb-typed-card'),
      props: { label: 'x', count: 0 },
      properties: { item: null as { id: string } | null },
      events: {
        'value-change': eventType<{ value: string }>(),
        'value-reset': eventType(),
      },
      state: (_inputs, host) => ({
        change: (value: string): boolean => host.emit('value-change', { value }),
        reset: (): boolean => host.emit('value-reset'),
      }),
      template: (state, { label }) =>
        html`<button @click=${() => state.change(label())}>${label()}</button>
          <i @click=${() => state.reset()}></i>`,
    });
    const el = new Card();

    const label: string = el.label;
    const count: number = el.count;
    el.item = { id: 'a' };
    // Never called: these exist so `tsc` proves the instance members are typed.
    const neverRun = (): void => {
      // @ts-expect-error — `count` is declared `number`.
      el.count = 'not a number';
      // @ts-expect-error — `item` is declared `{ id: string } | null`.
      el.item = { id: 1 };
      // @ts-expect-error — `missing` is not a declared input.
      void el.missing;
    };
    void neverRun;
    const details: string[] = [];
    el.addEventListener('value-change', (event) => {
      details.push(event.detail.value);
    });
    el.addEventListener('value-reset', (event) => {
      const detail: null = event.detail;
      details.push(String(detail));
    });
    // An undeclared name still resolves to the platform's own overloads.
    el.addEventListener('click', (event) => {
      const button: number = event.button;
      void button;
    });

    // `ElementOf` names the instance type for an `HTMLElementTagNameMap` augmentation.
    const same: Equals<ElementOf<typeof Card>, InstanceType<typeof Card>> = true;
    void same;
    // An existing `CustomElementConstructor` annotation still accepts the typed class.
    const erased: CustomElementConstructor = Card;
    const typed: DefinedViewConstructor = defineView({ state: () => ({}), template: () => html`` });

    mountElement(el, { parent: document.body });
    expect([label, count, el.item]).toEqual(['x', 0, { id: 'a' }]);
    el.querySelector('button')?.click();
    el.querySelector('i')?.click();
    expect(details).toEqual(['x', 'null']);
    expect(typeof erased).toBe('function');
    expect(typeof typed).toBe('function');
  });
});
