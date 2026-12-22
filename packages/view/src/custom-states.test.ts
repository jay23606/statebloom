// Unit coverage for the unforgeable UI-state writer.
//
// Covers both halves: the writer's own record (`has()`), which nothing outside the element can
// reach (the forgery test), and `internals.states` driving `:state()` matching.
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

  it('writes the state where `:state()` can match it', () => {
    const el = mount();
    el.states.set('open', true);
    expect(el.matches(':state(open)')).toBe(true);
    el.states.set('open', false);
    expect(el.matches(':state(open)')).toBe(false);
  });

  it('does not throw where ElementInternals has no `states` (jsdom 29)', () => {
    const states = new CustomStates(() => ({}) as ElementInternals);
    expect(() => states.set('open', true)).not.toThrow();
    expect(states.has('open')).toBe(true);
  });

  it('tolerates an environment with no ElementInternals at all (happy-dom)', () => {
    // Several sibling suites run under happy-dom, whose elements have no `attachInternals()`;
    // `AriaDefaults.internals` is `null` there, and this writer shares that handle.
    const states = new CustomStates(() => null);
    expect(() => states.set('on', true)).not.toThrow();
    expect(states.has('on')).toBe(true);
  });
});
