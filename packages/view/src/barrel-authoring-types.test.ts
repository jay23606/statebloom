// @vitest-environment happy-dom
// Pins that the two authoring types a `defineView` component needs once its `state` factory
// outgrows an inline arrow are nameable from the published barrels.
//
// Why a separate file: it is the only test here that imports from both barrels at once.
// `DefineViewHost` is pinned on `./index.js` and `./view.js`, and `AriaDefaults`/
// `AriaDefaultAttribute` on `./view.js`. `view.test.ts` cannot host it: that file imports from
// `./view.js` only (that single-source rule is what it proves), and importing `./index.js` beside it
// would silently drop the invariant. `define-view.test.ts` cannot host it either: its cases import
// the leaf `./define-view.js`, which makes this pin vacuous, because the leaf module exports these
// names whether or not the barrels re-export them.
//
// Why a type-level pin and not a name-resolution one: `expect(typeof x)` cannot see an interface,
// and a bare `import type { DefineViewHost }` only proves the name resolves. The contract is
// ergonomic: `state`'s second parameter is a `DefineViewHost`, so an author who writes `state` as a
// standalone, explicitly annotated function (rather than an inline arrow whose parameters
// TypeScript infers) must be able to spell the annotation from the entry point they import
// `defineView` from. Both factories below are written in that shape, annotated with
// barrel-imported types, and `tsc` (which covers this package's `src/**/*`, test files included)
// enforces it. The runtime assertions after them make sure vitest executes the file, so it is not a
// typecheck-only artifact.
//
// The `/view` half matters because `defineView`'s host exposes `host.ariaDefaults` and `/view`
// exports `defineView`, so that entry point hands a consumer an `AriaDefaults` instance whose type
// it must also export.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, freshTag as statebloomFreshTag, mountElement } from '@statebloom/testing';
import {
  defineView as rootDefineView,
  html as rootHtml,
  type DefineViewHost as RootDefineViewHost,
  type InputAccessors as RootInputAccessors,
} from './index.js';
import {
  AriaDefaults,
  defineView,
  eventType,
  html,
  signal,
  type AriaDefaultAttribute,
  type DefineViewHost,
  type DefineViewOptions,
  type InputAccessors,
  type PropAccessors,
  type ReadonlySignal,
  type Signal,
  type ViewEventDeclaration,
} from './view.js';

const freshTag = (): `${string}-${string}` => statebloomFreshTag('sb-barrel-types-test');

afterEach(() => {
  cleanup();
});

// --- the `./view.js` half: DefineViewHost + AriaDefaults + AriaDefaultAttribute ---------------------

type DisclosureProps = { label: string };
type DisclosureEvents = { 'toggle-change': ViewEventDeclaration<{ open: boolean }> };
type DisclosureCssStates = { open: boolean };
type DisclosureState = {
  label: ReadonlySignal<string>;
  open: ReadonlySignal<boolean>;
  toggle(): void;
};

/** Records what the standalone factory did, so the runtime assertions have something to read. */
const disclosureLog: { disposed: number } = { disposed: 0 };

/**
 * A `state` factory written the way a real component writes one once it stops fitting in an inline
 * arrow: standalone, hoisted out of the `defineView` call, and explicitly annotated. Every type in
 * the signature and body comes from `./view.js` — the entry point a lean consumer imports
 * `defineView` from — so this does not compile unless that entry point exports all of them.
 */
function createDisclosureState(
  inputs: InputAccessors<DisclosureProps>,
  host: DefineViewHost<DisclosureEvents, DisclosureCssStates>
): DisclosureState {
  const open: Signal<boolean> = signal(false);
  // `host.ariaDefaults` is handed out by an API `/view` exports, so its type has to be nameable from
  // `/view` too. The explicit annotation is required: an inferred `const` would compile with
  // `AriaDefaults` unexported and prove nothing.
  const ariaDefaults: AriaDefaults = host.ariaDefaults;
  const expanded: AriaDefaultAttribute = 'aria-expanded';
  ariaDefaults.set('role', 'group');
  ariaDefaults.set(expanded, 'false');
  host.addDisposer(() => {
    disclosureLog.disposed += 1;
  });
  return {
    label: inputs.label,
    open,
    toggle(): void {
      const next = !open();
      open.set(next);
      host.cssStates.set('open', next);
      ariaDefaults.set(expanded, String(next));
      host.emit('toggle-change', { open: next });
    },
  };
}

// --- the `./index.js` half: DefineViewHost on the root barrel ---------------------------------------

/** Records the root-barrel factory's disposer, per the note on {@link disclosureLog}. */
const counterLog: { disposed: number } = { disposed: 0 };

/**
 * The same standalone shape against the root barrel, and against the default type arguments of
 * both authoring types: the annotation an author writes for a component that declares no props, no
 * property-only inputs, no events and no CSS states. That is the common case, and the one where
 * spelling the generics out would be pure ceremony.
 *
 * Both `InputAccessors` and `DefineViewHost` are written bare here, so this does not compile if
 * either default is removed (an author would otherwise have to write
 * `RootInputAccessors<Record<never, never>, Record<never, never>>`, retyping the library's default).
 */
function createCounterState(
  _inputs: RootInputAccessors,
  host: RootDefineViewHost
): { count: Signal<number> } {
  const count = signal(0);
  host.addDisposer(() => {
    counterLog.disposed += 1;
  });
  return { count };
}

// --- the defaults are the library's own, not merely present -------------------------------------

/**
 * Invariant type equality (the conditional-type identity trick). A plain `extends` check is
 * bivariant enough to accept a widened default, which is exactly the failure this has to catch.
 */
type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

/**
 * Omitting the arguments above proves a default exists. It does not prove which one, and the
 * default must match `DefineViewOptions`' own: a different default would be worse than none, since
 * the author would still be retyping, only to correct the library rather than to fill it in.
 *
 * So this compares against `DefineViewOptions` itself rather than restating `Record<never, never>`.
 * `state`'s first parameter is `InputAccessors<P, R>`, so with `DefineViewOptions`' own `P`/`R`
 * defaults in play it resolves to whatever that type calls the empty case. If the defaults change
 * on one of the two types and not the other, this stops compiling, which a literal
 * `Record<never, never>` on both sides would not catch.
 */
const inputAccessorDefaultsMatchDefineViewOptions: Equals<
  InputAccessors,
  Parameters<DefineViewOptions<unknown>['state']>[0]
> = true;

/** The same claim for `PropAccessors`, the other generic that needs a default. */
const propAccessorDefaultIsTheEmptyPropMap: Equals<
  PropAccessors,
  PropAccessors<Record<never, never>>
> = true;

describe('runtime barrels — standalone `state` factories', () => {
  it('a `/view`-imported DefineViewHost/AriaDefaults factory drives a real element', async () => {
    const tag = freshTag();
    disclosureLog.disposed = 0;
    const emitted: { open: boolean }[] = [];
    defineView({
      tag,
      props: { label: 'Details' },
      events: { 'toggle-change': eventType<{ open: boolean }>() },
      cssStates: { open: false },
      state: createDisclosureState,
      template: (state) =>
        html`<button class="t" @click=${(): void => state.toggle()}>
          ${state.label()}:${String(state.open())}
        </button>`,
    });

    const el = document.createElement(tag);
    el.addEventListener('toggle-change', (event) => {
      emitted.push((event as CustomEvent<{ open: boolean }>).detail);
    });
    mountElement(el, { parent: document.body });

    // The ARIA defaults the standalone factory wrote through the barrel-imported `AriaDefaults`.
    expect(el.getAttribute('role')).toBe('group');
    expect(el.getAttribute('aria-expanded')).toBe('false');
    expect(el.querySelector('.t')?.textContent?.replaceAll(/\s+/g, '')).toBe('Details:false');

    el.querySelector('.t')?.dispatchEvent(new Event('click', { bubbles: true }));
    expect(el.getAttribute('aria-expanded')).toBe('true');
    expect(el.querySelector('.t')?.textContent?.replaceAll(/\s+/g, '')).toBe('Details:true');
    expect(emitted).toEqual([{ open: true }]);

    expect(disclosureLog.disposed).toBe(0);
    el.remove();
    await Promise.resolve(); // the terminal `addDisposer` teardown runs at end of microtask
    expect(disclosureLog.disposed).toBe(1);
  });

  it("the authoring types default their generics to `DefineViewOptions`' own", () => {
    // The compile-time claim is the two `Equals` consts above; this executes them so the assertion
    // is not a typecheck-only artifact vitest never runs, per this file's header.
    expect(inputAccessorDefaultsMatchDefineViewOptions).toBe(true);
    expect(propAccessorDefaultIsTheEmptyPropMap).toBe(true);
  });

  it('a root-barrel-imported DefineViewHost factory drives a real element', async () => {
    const tag = freshTag();
    counterLog.disposed = 0;
    rootDefineView({
      tag,
      state: createCounterState,
      template: ({ count }) =>
        rootHtml`<button class="c" @click=${(): void => count.set(count() + 1)}>
          ${count()}
        </button>`,
    });

    const el = document.createElement(tag);
    mountElement(el, { parent: document.body });
    expect(el.querySelector('.c')?.textContent?.trim()).toBe('0');

    el.querySelector('.c')?.dispatchEvent(new Event('click', { bubbles: true }));
    expect(el.querySelector('.c')?.textContent?.trim()).toBe('1');

    expect(counterLog.disposed).toBe(0);
    el.remove();
    await Promise.resolve(); // the terminal `addDisposer` teardown runs at end of microtask
    expect(counterLog.disposed).toBe(1);
  });
});
