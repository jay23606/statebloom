// @vitest-environment happy-dom
// Dedicated coverage for registerAutoCleanup(). Deliberately does not also call
// `afterEach(cleanup)` manually anywhere in this file, so every assertion here is proof of
// registerAutoCleanup()'s own wiring — not of a parallel manual teardown doing the real work.
import { describe, expect, it } from 'vitest';
import { freshTag } from './fresh-tag.js';
import { mount, registerAutoCleanup } from './mount.js';

// The cases below hand state to the next case, so this block is pinned to declaration
// order (`shuffle: false`) and stays order-independent of every other block and file under
// `--sequence.shuffle` with `isolate: false`.
describe(
  'registerAutoCleanup() tears fixtures down between tests, including a failing one',
  {
    shuffle: false,
  },
  () => {
    registerAutoCleanup();

    let fromFailingTest: HTMLElement | undefined;
    let fromPassingTest: HTMLElement | undefined;

    it.fails('a deliberately failing test leaves its fixture mounted at the moment it throws', () => {
      const tag = freshTag();
      customElements.define(tag, class extends HTMLElement {});
      const handle = mount(tag);
      fromFailingTest = handle.el;
      expect(document.body.contains(fromFailingTest)).toBe(true);
      throw new Error('deliberate failure — proves teardown-after-failure');
    });

    it("the failing test's fixture was already removed by the time this test runs", () => {
      expect(fromFailingTest).toBeDefined();
      // registerAutoCleanup()'s afterEach ran after the previous test threw — Vitest's afterEach
      // contract guarantees this regardless of pass/fail, and this asserts our cleanup() actually did
      // its job when that hook fired.
      expect(document.body.contains(fromFailingTest!)).toBe(false);
    });

    it('mounts a fixture with no manual cleanup() call — proving auto-teardown also covers ordinary passing tests', () => {
      const tag = freshTag();
      customElements.define(tag, class extends HTMLElement {});
      const handle = mount(tag);
      fromPassingTest = handle.el;
      expect(document.body.contains(fromPassingTest)).toBe(true);
    });

    it("the previous passing test's fixture was also removed automatically between cases", () => {
      expect(fromPassingTest).toBeDefined();
      expect(document.body.contains(fromPassingTest!)).toBe(false);
    });
  }
);

describe('registerAutoCleanup() without a global afterEach available', () => {
  it('throws a descriptive, actionable error instead of silently doing nothing', () => {
    const original = (globalThis as { afterEach?: unknown }).afterEach;
    Reflect.deleteProperty(globalThis, 'afterEach');
    try {
      expect(() => registerAutoCleanup()).toThrow(/afterEach/);
    } finally {
      (globalThis as { afterEach?: unknown }).afterEach = original;
    }
  });
});
