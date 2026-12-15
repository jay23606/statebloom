// @vitest-environment happy-dom
// Coverage for `cx`, the shared `clsx`-shaped, dependency-free class-composition helper used by the
// package's components (forms, overlays/combobox, icon.ts, visually-hidden.ts). The
// final `it` pins AC5: a stable output string must not provoke a DOM attribute write under
// lit-html's own `AttributePart` dirty-check, which is why a plain `class=${cx(...)}`
// interpolation needs no `classMap` directive.
import { describe, expect, it, vi } from 'vitest';
import { html } from 'lit-html';
import { render } from './render.js';
import { cx } from './cx.js';

describe('cx (clsx-shaped, dependency-free class composition)', () => {
  it('joins plain strings in argument order', () => {
    expect(cx('foo', 'bar')).toBe('foo bar');
  });

  it('preserves the existing `Array<string | undefined>` call-site shape (the four private copies)', () => {
    // Falsy (undefined) parts are filtered and the rest joined.
    const base: string = 'flex items-center';
    const extra: string | undefined = undefined;
    expect(cx(base, extra)).toBe('flex items-center');
    expect(cx(base, 'text-sm')).toBe('flex items-center text-sm');
  });

  it('filters every falsy scalar — null, undefined, false, true, 0, NaN, empty string', () => {
    expect(cx('a', null, undefined, false, true, 0, Number.NaN, '', 'b')).toBe('a b');
  });

  it('stringifies truthy numbers and drops 0 / NaN', () => {
    expect(cx(1, 2, 0, Number.NaN, 3)).toBe('1 2 3');
  });

  it('emits an object key iff its value is truthy (boolean-map form)', () => {
    expect(cx({ active: true, hidden: false, count: 1, empty: 0, name: 'x', missing: null })).toBe(
      'active count name'
    );
  });

  it('flattens arbitrarily nested arrays recursively', () => {
    expect(cx(['a', ['b', ['c', ['d']]]], 'e')).toBe('a b c d e');
  });

  it('composes mixed strings, arrays, and objects in insertion order', () => {
    expect(cx('base', ['x', { active: true, hidden: false }], undefined, { y: 1 })).toBe(
      'base x active y'
    );
  });

  it('does NOT dedupe (clsx semantics — repeated tokens are kept)', () => {
    expect(cx('a', 'a', { a: true })).toBe('a a a');
  });

  it('returns the empty string when nothing is truthy', () => {
    expect(cx()).toBe('');
    expect(cx(null, undefined, false, '', 0, { a: false }, [null, ['']])).toBe('');
  });

  it('does not rewrite the class attribute when a re-render produces the same string (lit-html AttributePart dirty-check, AC5)', () => {
    const container = document.createElement('div');
    // A single render call site (as in a real component template re-invoked across updates), so
    // lit-html reuses the same `<div>` node and its `AttributePart` across renders. Re-rendering a
    // template from a different source location would replace the whole subtree instead.
    const paint = (classInput: string): void => {
      render(html`<div class=${classInput}></div>`, container);
    };

    // First render commits `class="base active"` from an object-form input.
    paint(cx('base', { active: true, hidden: false }));
    const div = container.querySelector('div');
    expect(div).not.toBeNull();
    if (!div) throw new Error('div not rendered');
    expect(div.getAttribute('class')).toBe('base active');

    // Spy after the first commit, then re-render with differently shaped inputs (array + object +
    // undefined) that reduce to the same class string. lit-html's AttributePart compares the
    // committed string and must skip the DOM write entirely: no setAttribute, no removeAttribute.
    const setSpy = vi.spyOn(div, 'setAttribute');
    const removeSpy = vi.spyOn(div, 'removeAttribute');

    paint(cx(['base'], 'active', undefined, { hidden: false }));

    expect(setSpy).not.toHaveBeenCalled();
    expect(removeSpy).not.toHaveBeenCalled();
    expect(div.getAttribute('class')).toBe('base active');

    // Control: a different string does commit, proving the spy would have caught a write.
    paint(cx('base', { active: false, changed: true }));
    expect(setSpy).toHaveBeenCalledTimes(1);
    expect(div.getAttribute('class')).toBe('base changed');
  });
});
