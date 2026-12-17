// @vitest-environment happy-dom
// defineView's declared custom-event and CSS-state channels.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, freshTag as statebloomFreshTag, mountElement } from '@statebloom/testing';
import { html } from 'lit-html';
import {
  defineView,
  eventType,
  setDefineViewInstrumentationHook,
  type DefineViewInstrumentationTarget,
} from './define-view.js';
import { withNodeEnv } from './environment.test.support.js';

const freshTag = (): `${string}-${string}` => statebloomFreshTag('sb-test-view');

// Fixtures connect through `mountElement(el, { parent: document.body })` so `cleanup()` removes
// them — see define-view.test.ts's header for why.
afterEach(cleanup);

// The two declaration channels: dispatched custom events (`events` + `host.emit`) and CSS
// `:state()` hooks (`cssStates` + `host.cssStates`, using the unforgeable `ElementInternals.states`
// channel of `CustomStates`). Both are opt-in and additive; the last suite below is the AC1
// additivity proof (a definition declaring neither channel behaves as one written without them).
//
// happy-dom (this file's environment) implements no `attachInternals()`, so the CSS-state suites
// install a stub on `HTMLElement.prototype` and assert against the `CSSStateSet` it returns. That
// makes "the name reached the real internals channel" (not merely `CustomStates`' own `#present`
// record) assertable here, and lets a test prove `attachInternals()` is not called at all for a
// definition that declares no CSS states.
interface StubbedInternals {
  readonly attachCount: () => number;
  readonly statesOf: (el: Element) => Set<string> | undefined;
}

function withAttachInternalsStub(run: (stub: StubbedInternals) => void): void {
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'attachInternals');
  let attachCount = 0;
  const statesByElement = new WeakMap<Element, Set<string>>();
  Object.defineProperty(HTMLElement.prototype, 'attachInternals', {
    configurable: true,
    writable: true,
    value(this: HTMLElement) {
      attachCount += 1;
      const states = new Set<string>();
      statesByElement.set(this, states);
      return { states };
    },
  });
  try {
    run({ attachCount: () => attachCount, statesOf: (el) => statesByElement.get(el) });
  } finally {
    if (original === undefined) {
      delete (HTMLElement.prototype as unknown as { attachInternals?: unknown }).attachInternals;
    } else {
      Object.defineProperty(HTMLElement.prototype, 'attachInternals', original);
    }
  }
}

/** A connected container the element under test mounts into, so an event listener for a bubbling
 * event can be attached to something `cleanup()` removes (never to `document.body` itself, which
 * survives the test and would leak the listener into every sibling suite). */
function mountedContainer(): HTMLElement {
  const container = document.createElement('div');
  mountElement(container, { parent: document.body });
  return container;
}

describe('defineView — declared events', () => {
  it('emits a declared event as a real CustomEvent carrying the declared detail', () => {
    const tag = freshTag();
    defineView({
      tag,
      events: { 'value-change': eventType<{ value: string }>() },
      state: (_inputs, host) => ({
        fire: (): boolean => host.emit('value-change', { value: 'x' }),
      }),
      template: (state) => html`<button @click=${state.fire}>go</button>`,
    });
    const container = mountedContainer();
    const el = document.createElement(tag);
    container.append(el);
    const seen: CustomEvent<{ value: string }>[] = [];
    container.addEventListener('value-change', (event) => {
      seen.push(event as CustomEvent<{ value: string }>);
    });
    el.querySelector('button')?.click();
    expect(seen).toHaveLength(1);
    expect(seen[0]?.detail).toEqual({ value: 'x' });
    expect(seen[0]?.target).toBe(el);
  });

  it('defaults a declared event to bubbles + composed, and not cancelable', () => {
    const tag = freshTag();
    defineView({
      tag,
      events: { 'plain-ping': eventType() },
      state: (_inputs, host) => ({ fire: (): boolean => host.emit('plain-ping') }),
      template: (state) => html`<button @click=${state.fire}>go</button>`,
    });
    const container = mountedContainer();
    const el = document.createElement(tag);
    container.append(el);
    const seen: Event[] = [];
    container.addEventListener('plain-ping', (event) => seen.push(event));
    el.querySelector('button')?.click();
    expect(seen).toHaveLength(1);
    expect(seen[0]?.bubbles).toBe(true);
    expect(seen[0]?.composed).toBe(true);
    expect(seen[0]?.cancelable).toBe(false);
    // A detail-less declaration dispatches `detail: null`, the platform's own CustomEvent default.
    expect((seen[0] as CustomEvent<unknown>).detail).toBeNull();
  });

  it('honours a declaration that opts out of bubbling and into cancelable', () => {
    const tag = freshTag();
    defineView({
      tag,
      events: {
        'local-commit': eventType({ bubbles: false, cancelable: true, composed: false }),
      },
      state: (_inputs, host) => ({ fire: (): boolean => host.emit('local-commit') }),
      template: (state) => html`<button @click=${state.fire}>go</button>`,
    });
    const container = mountedContainer();
    const el = document.createElement(tag);
    container.append(el);
    const bubbledUp: Event[] = [];
    container.addEventListener('local-commit', (event) => bubbledUp.push(event));
    const onElement: Event[] = [];
    el.addEventListener('local-commit', (event) => {
      onElement.push(event);
      event.preventDefault();
    });
    el.querySelector('button')?.click();
    expect(onElement).toHaveLength(1);
    expect(onElement[0]?.bubbles).toBe(false);
    expect(onElement[0]?.cancelable).toBe(true);
    // `bubbles: false` really means the parent never hears it.
    expect(bubbledUp).toHaveLength(0);
  });

  it('returns dispatchEvent’s verdict, so a cancelable event’s preventDefault is observable', () => {
    const tag = freshTag();
    const results: boolean[] = [];
    defineView({
      tag,
      events: { 'may-cancel': eventType({ cancelable: true }) },
      state: (_inputs, host) => ({
        fire: (): void => {
          results.push(host.emit('may-cancel'));
        },
      }),
      template: (state) => html`<button @click=${state.fire}>go</button>`,
    });
    const container = mountedContainer();
    const el = document.createElement(tag);
    container.append(el);
    el.querySelector('button')?.click();
    el.addEventListener('may-cancel', (event) => event.preventDefault());
    el.querySelector('button')?.click();
    expect(results).toEqual([true, false]);
  });

  it('throws in dev when emitting an event the definition never declared', () => {
    const tag = freshTag();
    defineView({
      tag,
      events: { declared: eventType() },
      state: () => ({}),
      template: () => html`<i></i>`,
    });
    const el = document.createElement(tag);
    mountElement(el, { parent: document.body });
    // The types already forbid this; the runtime guard is what a JS consumer (or a stale hand-written
    // `.d.ts`) actually hits, and it must name the offending event, not fail silently.
    expect(() => (el as unknown as { emit: (type: string) => boolean }).emit('undeclared')).toThrow(
      /emit\("undeclared"\)/
    );
  });

  it('warns and does not dispatch, instead of throwing, when emitting an undeclared event in production', () => {
    const tag = freshTag();
    defineView({
      tag,
      events: { declared: eventType() },
      state: () => ({}),
      template: () => html`<i></i>`,
    });
    const container = mountedContainer();
    const el = document.createElement(tag);
    container.append(el);
    const seen: Event[] = [];
    container.addEventListener('undeclared', (event) => seen.push(event));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      withNodeEnv('production', () => {
        expect(() =>
          (el as unknown as { emit: (type: string) => boolean }).emit('undeclared')
        ).not.toThrow();
      });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(seen).toHaveLength(0);
    } finally {
      warn.mockRestore();
    }
  });

  it('throws at definition time for an empty event name', () => {
    expect(() =>
      defineView({
        tag: freshTag(),
        events: { '': eventType() },
        state: () => ({}),
        template: () => html`<i></i>`,
      })
    ).toThrow(/empty/i);
  });
});

describe('defineView — declared CSS state hooks', () => {
  it('writes a declared state to the element’s own ElementInternals.states', () => {
    withAttachInternalsStub((stub) => {
      const tag = freshTag();
      defineView({
        tag,
        cssStates: { open: false },
        state: (_inputs, host) => ({ open: (): void => host.cssStates.set('open', true) }),
        template: (state) => html`<button @click=${state.open}>go</button>`,
      });
      const el = document.createElement(tag);
      mountElement(el, { parent: document.body });
      // Declared-but-initially-absent: nothing has been written, so no handle was ever attached.
      expect(stub.attachCount()).toBe(0);
      el.querySelector('button')?.click();
      expect(stub.statesOf(el)?.has('open')).toBe(true);
      expect(stub.attachCount()).toBe(1);
    });
  });

  it('applies a declared initial presence of true before the first render', () => {
    withAttachInternalsStub((stub) => {
      const tag = freshTag();
      defineView({
        tag,
        cssStates: { busy: true, open: false },
        state: () => ({}),
        template: () => html`<i></i>`,
      });
      const el = document.createElement(tag);
      mountElement(el, { parent: document.body });
      expect(stub.statesOf(el)?.has('busy')).toBe(true);
      expect(stub.statesOf(el)?.has('open')).toBe(false);
    });
  });

  it('round-trips presence through has(), and delete removes it from the live state set', () => {
    withAttachInternalsStub((stub) => {
      const tag = freshTag();
      let writer: { has: (n: 'open') => boolean; set: (n: 'open', p: boolean) => void } | undefined;
      defineView({
        tag,
        cssStates: { open: false },
        state: (_inputs, host) => {
          writer = host.cssStates;
          return {};
        },
        template: () => html`<i></i>`,
      });
      const el = document.createElement(tag);
      mountElement(el, { parent: document.body });
      expect(writer?.has('open')).toBe(false);
      writer?.set('open', true);
      expect(writer?.has('open')).toBe(true);
      expect(stub.statesOf(el)?.has('open')).toBe(true);
      writer?.set('open', false);
      expect(writer?.has('open')).toBe(false);
      expect(stub.statesOf(el)?.has('open')).toBe(false);
    });
  });

  it('throws at definition time for a state name that is not a CSS <custom-ident>', () => {
    for (const name of ['1open', 'is open', 'open.x', '']) {
      expect(() =>
        defineView({
          tag: freshTag(),
          cssStates: { [name]: false },
          state: () => ({}),
          template: () => html`<i></i>`,
        })
      ).toThrow(/custom-ident/);
    }
  });

  it('accepts the dashed and underscored names a CSS <custom-ident> allows', () => {
    for (const name of ['open', '_open', '-open', '--open', 'is-open-2']) {
      expect(() =>
        defineView({
          tag: freshTag(),
          cssStates: { [name]: false },
          state: () => ({}),
          template: () => html`<i></i>`,
        })
      ).not.toThrow();
    }
  });
});

describe('defineView — declaration-channel reserved names', () => {
  it('rejects an input named emit, which the declared-event channel owns', () => {
    expect(() =>
      defineView({
        tag: freshTag(),
        props: { emit: '' },
        state: () => ({}),
        template: () => html`<i></i>`,
      })
    ).toThrow(/collides with a reserved/);
  });

  it('rejects an input named cssStates, which the declared-state channel owns', () => {
    expect(() =>
      defineView({
        tag: freshTag(),
        properties: { cssStates: null },
        state: () => ({}),
        template: () => html`<i></i>`,
      })
    ).toThrow(/collides with a reserved/);
  });
});

describe('defineView — declaring neither channel is unchanged (AC1 additivity)', () => {
  it('renders, re-renders on a prop write, and tears down exactly as before', async () => {
    let disposed = 0;
    withAttachInternalsStub((stub) => {
      const tag = freshTag();
      defineView({
        tag,
        props: { label: 'a' },
        state: (_inputs, host) => {
          host.addDisposer(() => {
            disposed += 1;
          });
          return {};
        },
        template: (_state, inputs) => html`<span class="v">${inputs.label()}</span>`,
      });
      const el = document.createElement(tag) as HTMLElement & { label: string };
      const dispatched: string[] = [];
      const nativeDispatch = el.dispatchEvent.bind(el);
      el.dispatchEvent = (event: Event): boolean => {
        dispatched.push(event.type);
        return nativeDispatch(event);
      };
      mountElement(el, { parent: document.body });
      expect(el.querySelector('.v')?.textContent).toBe('a');
      el.label = 'b';
      expect(el.querySelector('.v')?.textContent).toBe('b');
      el.setAttribute('label', 'c');
      expect(el.querySelector('.v')?.textContent).toBe('c');
      el.remove();
      // Both channels are inert for a definition that declares neither: nothing is dispatched, and no
      // `ElementInternals` handle is ever attached.
      expect(dispatched).toEqual([]);
      expect(stub.attachCount()).toBe(0);
    });
    // The terminal `addDisposer` teardown runs at the end of the removal's microtask.
    await Promise.resolve();
    expect(disposed).toBe(1);
  });

  it('describes a plain props/properties definition without a custom-channel descriptor', () => {
    const tag = freshTag();
    const targets: DefineViewInstrumentationTarget[] = [];
    setDefineViewInstrumentationHook((target) => targets.push(target));
    try {
      defineView({
        tag,
        properties: { rows: [] as string[] },
        props: { count: 0 },
        state: () => ({}),
        template: () => html`<i></i>`,
      });
      const el = document.createElement(tag);
      mountElement(el, { parent: document.body });
      expect(targets[0]?.describeInputs()).toEqual([
        {
          channel: 'attribute',
          name: 'count',
          type: 'number',
          attribute: { constraint: 'none', name: 'count', reflect: false },
        },
        { channel: 'property', name: 'rows', type: 'object' },
      ]);
    } finally {
      setDefineViewInstrumentationHook(null);
    }
  });

  it('types emit and cssStates against the declarations (compile-time only, never invoked)', () => {
    const tag = freshTag();
    defineView({
      tag,
      cssStates: { open: false },
      events: { 'value-change': eventType<{ value: string }>() },
      state: (_inputs, host) => ({
        // Never called: these exist so `typecheck` proves the channel is typed.
        neverRun: (): void => {
          // @ts-expect-error — "nope" is not one of the declared event names.
          host.emit('nope');
          // @ts-expect-error — the declared detail type is `{ value: string }`, not a number.
          host.emit('value-change', 3);
          // @ts-expect-error — a declared event with a detail type cannot be emitted bare.
          host.emit('value-change');
          // @ts-expect-error — "closed" is not one of the declared CSS state names.
          host.cssStates.set('closed', true);
        },
      }),
      template: () => html`<i></i>`,
    });
    const el = document.createElement(tag);
    mountElement(el, { parent: document.body });
    expect(el.querySelector('i')).not.toBeNull();
  });
});
