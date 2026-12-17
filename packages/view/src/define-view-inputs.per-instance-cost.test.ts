/** @vitest-environment jsdom */
// The fixed work a `defineView` element pays per instance must not scale with the number of
// declared inputs. The input set is fixed per definition, so its accessors live on the generated
// class's prototype (installed once, at definition time); an instance only creates its backing
// signals. Own accessors installed by `Object.defineProperty` in the constructor would cost 8
// installs per row for the 8-input view below. jsdom (not happy-dom) because the pre-upgrade case
// needs the platform's in-place upgrade, as in `define-view-inputs.upgrade.test.ts`.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, freshTag, mountElement } from '@statebloom/testing';
import { html } from 'lit-html';
import { defineView } from './define-view.js';

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

const ROW_PROPS = { a: '', b: '', c: 0, d: 0, e: false, f: false };
const ROW_PROPERTIES = { item: null as object | null, onPick: null as (() => void) | null };
/** The declared input names. jsdom installs its own symbol-keyed wrapper link on every element, so
 * the count is narrowed to these. */
const ROW_INPUTS: ReadonlySet<PropertyKey> = new Set([
  ...Object.keys(ROW_PROPS),
  ...Object.keys(ROW_PROPERTIES),
]);

function defineRow(tag: `${string}-${string}`) {
  return defineView({
    tag,
    props: ROW_PROPS,
    properties: ROW_PROPERTIES,
    state: () => ({}),
    template: (_state, { a }) => html`<span>${a()}</span>`,
  });
}

describe('defineView — per-instance input setup', () => {
  it('installs no accessor per instance and allocates no fragment for a childless row', () => {
    const tag = freshTag('sb-zz-row-cost');
    defineRow(tag);
    const container = document.createElement('div');
    mountElement(container, { parent: document.body });

    const rows = 1000;
    const defineProperty = vi.spyOn(Object, 'defineProperty');
    const createFragment = vi.spyOn(document, 'createDocumentFragment');
    const elements: HTMLElement[] = [];
    for (let i = 0; i < rows; i += 1) elements.push(document.createElement(tag));
    const instances = new Set<unknown>(elements);
    const accessorInstalls = defineProperty.mock.calls.filter(
      ([target, key]) => instances.has(target) && ROW_INPUTS.has(key)
    ).length;
    defineProperty.mockRestore();
    container.append(...elements);
    const fragments = createFragment.mock.calls.length;

    expect({
      accessorInstallsPerRow: accessorInstalls / rows,
      fragmentsPerRow: fragments / rows,
    }).toEqual({ accessorInstallsPerRow: 0, fragmentsPerRow: 0 });
    expect(elements[0]?.querySelector('span')).not.toBeNull();
  });

  it('keeps inputs reachable through the prototype: `in` holds, own keys do not list them', () => {
    const Row = defineRow(freshTag('sb-zz-row-proto'));
    const el = new Row();
    mountElement(el, { parent: document.body });

    expect('a' in el && 'item' in el).toBe(true);
    expect(Object.keys(el).filter((key) => key === 'a' || key === 'item')).toEqual([]);
    expect(Object.getOwnPropertyDescriptor(Row.prototype, 'a')?.get).toBeTypeOf('function');

    // Each instance still has its own value behind the shared accessor.
    const other = new Row();
    el.a = 'first';
    el.item = { id: 1 };
    expect([el.a, other.a, el.item, other.item]).toEqual(['first', '', { id: 1 }, null]);
    expect(el.querySelector('span')?.textContent).toBe('first');
  });

  it('replays pre-upgrade property writes through the prototype accessors', () => {
    const tag = freshTag('sb-zz-row-upgrade');
    document.body.innerHTML = `<${tag}></${tag}>`;
    const el = document.body.firstElementChild as HTMLElement & Record<string, unknown>;
    el['a'] = 'before';
    el['item'] = { id: 'before' };

    const Row = defineRow(tag);

    expect(el.constructor).toBe(Row);
    // The own data properties were consumed, so the prototype accessors are reached again.
    expect(Object.prototype.hasOwnProperty.call(el, 'a')).toBe(false);
    expect([el['a'], el['item']]).toEqual(['before', { id: 'before' }]);
    el['a'] = 'after';
    expect(el.querySelector('span')?.textContent).toBe('after');
  });

  it('still rejects an input that collides with a reserved member', () => {
    expect(() =>
      defineView({
        props: { title: '' },
        state: () => ({}),
        template: () => html``,
      })
    ).toThrow(/collides with a reserved/);
    // A definition's own inputs are not reserved against themselves.
    expect(() => defineRow(freshTag('sb-zz-row-reserved'))).not.toThrow();
  });
});
