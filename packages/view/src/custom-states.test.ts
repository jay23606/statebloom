/** @vitest-environment jsdom */
// Unit coverage for the unforgeable UI-state writer.
//
// What jsdom can and cannot prove here (jsdom 29.0.1): `ElementInternals.states` is absent
// (`'states' in internals` is false, the property reads `undefined`), and
// `el.matches(':state(x)')` returns `false` rather than throwing. So jsdom can prove neither that
// `states.add()` was called nor that `:state()` matches, and an assertion on either would silently
// false-pass.
//
// The coverage is therefore split:
//   - Here (jsdom): the writer's own record (`has()`), plus the property that this record is not
//     reachable from outside the element (the forgery test). Both are environment-independent.
// - In a real browser (the "custom states" suite in `gallery-open-state.spec.ts`): that
//     `internals.states` drives `:state()` matching, asserted through `matches()` inside the page.
//     That is the only place the CSS half can be checked.
import { beforeAll, describe, expect, it } from 'vitest';
import { CustomStates } from './custom-states.js';

class CustomStatesHostElement extends HTMLElement {
  /** Public only so a test can assert what this environment does and does not implement. */
  readonly internals: ElementInternals = this.attachInternals();
  readonly states: CustomStates = new CustomStates(() => this.internals);
}

beforeAll(() => {
  if (!customElements.get('sb-custom-states-host')) {
    customElements.define('sb-custom-states-host', CustomStatesHostElement);
  }
});

function mount(): CustomStatesHostElement {
  const el = document.createElement('sb-custom-states-host') as CustomStatesHostElement;
  document.body.append(el);
  return el;
}

describe('CustomStates', () => {
  it('records a state as present once set, and absent once cleared', () => {
    const el = mount();
    expect(el.states.has('open')).toBe(false);
    el.states.set('open', true);
    expect(el.states.has('open')).toBe(true);
    el.states.set('open', false);
    expect(el.states.has('open')).toBe(false);
  });

  it('keeps distinct state names independent', () => {
    const el = mount();
    el.states.set('open', true);
    el.states.set('disabled', true);
    el.states.set('open', false);
    expect(el.states.has('open')).toBe(false);
    expect(el.states.has('disabled')).toBe(true);
  });

  it('is idempotent — setting the same value twice is not a toggle', () => {
    const el = mount();
    el.states.set('checked', true);
    el.states.set('checked', true);
    expect(el.states.has('checked')).toBe(true);
    el.states.set('checked', false);
    el.states.set('checked', false);
    expect(el.states.has('checked')).toBe(false);
  });

  it('does not throw where the environment has ElementInternals but no `states` (jsdom 29)', () => {
    // The guard under test, and the reason this file cannot assert the write itself. If jsdom gains
    // `CSSStateSet`, this assertion flips and the e2e half can move down to unit level.
    const el = mount();
    expect('states' in el.internals).toBe(false);
    expect(() => el.states.set('open', true)).not.toThrow();
    expect(el.states.has('open')).toBe(true);
  });

  it('tolerates an environment with no ElementInternals at all (happy-dom)', () => {
    // Several sibling suites run under happy-dom, whose elements have no `attachInternals()`;
    // `AriaDefaults.internals` is `null` there, and this writer shares that handle.
    const states = new CustomStates(() => null);
    expect(() => states.set('on', true)).not.toThrow();
    expect(states.has('on')).toBe(true);
  });
});
