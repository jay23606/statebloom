// @vitest-environment happy-dom
// Core mount()/mountElement()/cleanup()/unmount() coverage, using a plain, explicit
// `afterEach(cleanup)` (the manual wiring shape) so this file's assertions are independent of
// `registerAutoCleanup()` — that mechanism gets its own dedicated coverage in auto-cleanup.test.ts.
import { afterEach, describe, expect, it } from 'vitest';
import { freshTag } from './fresh-tag.js';
import { cleanup, mount, mountElement } from './mount.js';

afterEach(() => {
  cleanup();
});

describe('mount', () => {
  it('mounts an element under document.body and connects it', () => {
    const tag = freshTag();
    customElements.define(tag, class extends HTMLElement {});
    const handle = mount(tag);
    expect(document.body.contains(handle.el)).toBe(true);
    expect(handle.el.tagName.toLowerCase()).toBe(tag);
  });

  it('mounts under an explicit parent when opts.parent is given', () => {
    const tag = freshTag();
    customElements.define(tag, class extends HTMLElement {});
    const parent = document.createElement('section');
    document.body.append(parent);
    const handle = mount(tag, { parent });
    expect(parent.contains(handle.el)).toBe(true);
  });

  it('unmount() removes just that one fixture and is idempotent', () => {
    const tag = freshTag();
    customElements.define(tag, class extends HTMLElement {});
    const a = mount(tag);
    const b = mount(tag);
    a.unmount();
    expect(document.body.contains(a.el)).toBe(false);
    expect(document.body.contains(b.el)).toBe(true);
    expect(() => a.unmount()).not.toThrow(); // idempotent — second call is a no-op
  });
});

describe('mountElement', () => {
  it('mounts a pre-constructed element (e.g. with props already assigned)', () => {
    const tag = freshTag();
    customElements.define(tag, class extends HTMLElement {});
    const el = document.createElement(tag) as HTMLElement & { marker?: string };
    el.marker = 'pre-set';
    const handle = mountElement(el);
    expect(document.body.contains(handle.el)).toBe(true);
    expect((handle.el as HTMLElement & { marker?: string }).marker).toBe('pre-set');
  });
});

describe('mount / cleanup isolation (AC4)', () => {
  it('two sequential "tests" mounting the same logical component do not see each other\'s DOM', () => {
    const tag = freshTag();
    customElements.define(tag, class extends HTMLElement {});

    // "Test" 1
    const first = mount(tag);
    expect(document.querySelectorAll(tag)).toHaveLength(1);
    cleanup(); // the teardown a real afterEach would run between test cases

    // "Test" 2 — a fresh mount of the same tag must not see test 1's element.
    const second = mount(tag);
    expect(document.querySelectorAll(tag)).toHaveLength(1);
    expect(document.body.contains(first.el)).toBe(false);
    expect(second.el).not.toBe(first.el);
  });

  it('cleanup() is safe to call twice in a row', () => {
    const tag = freshTag();
    customElements.define(tag, class extends HTMLElement {});
    mount(tag);
    cleanup();
    expect(() => cleanup()).not.toThrow();
  });

  it("cleanup() removes every remaining fixture even when one fixture's own removal throws (failure-safe)", () => {
    const tag = freshTag();
    customElements.define(tag, class extends HTMLElement {});
    const poisoned = mount(tag);
    const healthy = mount(tag);

    // Sabotage just one fixture's removal — cleanup() must not let this abort the whole sweep.
    poisoned.el.remove = () => {
      throw new Error('simulated removal failure');
    };

    expect(() => cleanup()).not.toThrow();
    expect(document.body.contains(healthy.el)).toBe(false); // the healthy fixture still got cleaned
  });
});

describe('mount typing', () => {
  type Equals<A, B> =
    (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

  it('types el from HTMLElementTagNameMap for a listed tag', () => {
    const { el } = mount('input');
    const typed: Equals<typeof el, HTMLInputElement> = true;
    el.value = 'typed';
    expect([typed, el.tagName, el.value]).toEqual([true, 'INPUT', 'typed']);
  });

  it('types el as HTMLElement for a tag the map does not list', () => {
    const tag = freshTag();
    customElements.define(tag, class extends HTMLElement {});
    const { el } = mount(tag);
    const typed: Equals<typeof el, HTMLElement> = true;
    expect(typed).toBe(true);
  });

  it('creates, connects and types el as the instance of a registered class', () => {
    class Counter extends HTMLElement {
      count = 0;
      connects = 0;
      connectedCallback(): void {
        this.connects += 1;
      }
    }
    customElements.define(freshTag(), Counter);
    const { el } = mount(Counter);
    const typed: Equals<typeof el, Counter> = true;
    expect([
      typed,
      Object.getPrototypeOf(el) === Counter.prototype,
      el.isConnected,
      el.connects,
      el.count,
    ]).toEqual([true, true, true, 1, 0]);
  });

  it('mountElement keeps the element type it is given', () => {
    const { el } = mountElement(document.createElement('select'));
    const typed: Equals<typeof el, HTMLSelectElement> = true;
    expect(typed).toBe(true);
  });
});
