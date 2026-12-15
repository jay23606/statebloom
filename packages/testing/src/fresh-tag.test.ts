// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { freshTag } from './fresh-tag.js';

describe('freshTag', () => {
  it('never collides across many calls', () => {
    const tags = new Set<string>();
    for (let i = 0; i < 500; i++) {
      tags.add(freshTag());
    }
    expect(tags.size).toBe(500);
  });

  it('defaults to the sb-test prefix', () => {
    const tag = freshTag();
    expect(tag.startsWith('sb-test-')).toBe(true);
  });

  it('accepts a custom prefix', () => {
    const tag = freshTag('widget');
    expect(tag.startsWith('widget-')).toBe(true);
  });

  it('a defined tag stays defined — freshTag never re-mints a name customElements.define already claimed', () => {
    const first = freshTag();
    class Widget extends HTMLElement {}
    customElements.define(first, Widget);
    // The CustomElementRegistry can never unregister `first` — many more calls must never reissue
    // it, proving the counter is monotonic rather than merely "usually distinct".
    for (let i = 0; i < 50; i++) {
      expect(freshTag()).not.toBe(first);
    }
    expect(customElements.get(first)).toBe(Widget); // still the original registration — no clobber
  });

  it('never returns a registered tag after vi.resetModules()', async () => {
    vi.resetModules();
    const before = await import('./fresh-tag.js');
    customElements.define(before.freshTag('reset'), class extends HTMLElement {});
    vi.resetModules();
    const again = await import('./fresh-tag.js');
    expect(customElements.get(again.freshTag('reset'))).toBeUndefined();
  });

  it('works without a DOM (customElements undefined)', () => {
    vi.stubGlobal('customElements', undefined);
    try {
      expect(freshTag('nodom')).toMatch(/^nodom-\d+$/);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
