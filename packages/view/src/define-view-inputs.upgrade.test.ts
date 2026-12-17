/** @vitest-environment jsdom */
// defineView inputs across a real custom-element upgrade. jsdom implements the upgrade algorithm
// (the same object is upgraded in place, the constructor runs, then `attributeChangedCallback` fires
// for every observed attribute already present), which happy-dom does not; hence a separate jsdom
// file rather than a case in `define-view-inputs.test.ts`.
import { afterEach, describe, expect, it } from 'vitest';
import { html } from 'lit-html';
import { defineView } from './define-view.js';

let tagCounter = 0;
const nextTag = (): `${string}-${string}` => `zz-upgrade-input-${(tagCounter += 1)}`;

afterEach(() => {
  document.body.replaceChildren();
});

function defineLabelView(tag: `${string}-${string}`): void {
  defineView({
    tag,
    props: { label: 'default' },
    state: () => ({}),
    template: (_state, { label }) => html`<span>${label()}</span>`,
  });
}

type LabelElement = HTMLElement & { label?: string };

describe('defineView — inputs written before the element upgrades', () => {
  it('a property written after the markup attribute, both before upgrade, wins', () => {
    const tag = nextTag();
    document.body.innerHTML = `<${tag} label="from server markup"></${tag}>`;
    const el = document.body.firstElementChild as LabelElement;
    el.label = 'edited by the host (newer)'; // e.g. hydration code running before the lazy definition

    defineLabelView(tag);

    expect(el.querySelector('span')).not.toBeNull(); // sanity: upgraded and rendered
    expect(el.label).toBe('edited by the host (newer)'); //
    expect(el.querySelector('span')?.textContent).toBe('edited by the host (newer)');

    // a later attribute write still reaches the prop.
    el.setAttribute('label', 'set after upgrade');
    expect(el.label).toBe('set after upgrade');
    expect(el.querySelector('span')?.textContent).toBe('set after upgrade');
  });

  it('an attribute-only pre-upgrade element still takes the attribute', () => {
    const tag = nextTag();
    document.body.innerHTML = `<${tag} label="from markup"></${tag}>`;
    const el = document.body.firstElementChild as LabelElement;

    defineLabelView(tag);

    expect(el.label).toBe('from markup'); //
    expect(el.querySelector('span')?.textContent).toBe('from markup');
  });

  it('a property-only pre-upgrade element still takes the property', () => {
    const tag = nextTag();
    document.body.innerHTML = `<${tag}></${tag}>`;
    const el = document.body.firstElementChild as LabelElement;
    el.label = 'from property';

    defineLabelView(tag);

    expect(el.label).toBe('from property'); //
    expect(el.querySelector('span')?.textContent).toBe('from property');
  });
});
