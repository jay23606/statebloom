// @vitest-environment happy-dom
// Coverage for `fromObject`, the per-key-signals helper. Covers AC4:
//   (a) per-key isolation via a diamond over two keys of the same bag,
//   (b) unchanged-write dedupe (a same-value `.set()` on one key never notifies that key's
//       subscribers, and never touches a sibling key),
//   (c) composition inside a `defineView` `state()` factory.
import { describe, expect, it, vi } from 'vitest';
import { html } from 'lit-html';
import { batch, computed, effect } from './signals.js';
import { fromObject } from './from-object.js';
import { defineView } from './define-view.js';

let tagSeq = 0;
const freshTag = (): `${string}-${string}` => `sb-test-from-object-${tagSeq++}`;

describe('fromObject — per-key isolation', () => {
  it('a diamond over two keys recomputes the join exactly once and settles correctly', () => {
    const bag = fromObject({ a: 1, b: 10 });
    const left = computed(() => bag.a() + 1);
    const right = computed(() => bag.b() + 1);
    const sumRuns = vi.fn(() => left() + right());
    const sum = computed(sumRuns);

    const seen: number[] = [];
    effect(() => void seen.push(sum()));
    expect(seen).toEqual([13]); // (1+1) + (10+1)
    expect(sumRuns).toHaveBeenCalledTimes(1);

    batch(() => bag.a.set(2));
    expect(seen).toEqual([13, 14]); // (2+1) + (10+1), fired exactly once more
    expect(sumRuns).toHaveBeenCalledTimes(2); // no redundant recomputation of the join
  });

  it('reading one key subscribes only to that key — writing an untouched key does not re-run it', () => {
    const bag = fromObject({ a: 1, b: 2 });
    const aRuns = vi.fn(() => void bag.a());
    const bRuns = vi.fn(() => void bag.b());
    effect(aRuns);
    effect(bRuns);
    expect(aRuns).toHaveBeenCalledTimes(1);
    expect(bRuns).toHaveBeenCalledTimes(1);

    bag.a.set(5); // only the `a` subscriber should re-run
    expect(aRuns).toHaveBeenCalledTimes(2);
    expect(bRuns).toHaveBeenCalledTimes(1);
  });
});

describe('fromObject — unchanged-write dedupe', () => {
  it('writing the same value (Object.is) to a key does not notify that key’s subscribers', () => {
    const bag = fromObject({ a: 1 });
    const aRuns = vi.fn(() => void bag.a());
    effect(aRuns);
    expect(aRuns).toHaveBeenCalledTimes(1);

    bag.a.set(1); // unchanged under Object.is
    expect(aRuns).toHaveBeenCalledTimes(1);
  });

  it('an unchanged write to one key never touches a sibling key’s subscribers', () => {
    const bag = fromObject({ a: 1, b: 2 });
    const bRuns = vi.fn(() => void bag.b());
    effect(bRuns);
    expect(bRuns).toHaveBeenCalledTimes(1);

    bag.a.set(1); // same value, and a different key entirely
    expect(bRuns).toHaveBeenCalledTimes(1);
  });
});

describe('fromObject — composes inside a defineView state() factory', () => {
  it('renders per-key and updates only the written key when used as defineView state', () => {
    const tag = freshTag();
    const bag = fromObject({ count: 0, label: 'x' });
    defineView({
      tag,
      state: () => bag,
      template: ({ count, label }) =>
        html`<span class="c">${count()}</span><span class="l">${label()}</span>`,
    });
    const el = document.createElement(tag);
    document.body.append(el);
    expect(el.querySelector('.c')?.textContent).toBe('0');
    expect(el.querySelector('.l')?.textContent).toBe('x');

    bag.count.set(42);
    expect(el.querySelector('.c')?.textContent).toBe('42');
    expect(el.querySelector('.l')?.textContent).toBe('x'); // untouched key stays stable

    el.remove();
  });
});
