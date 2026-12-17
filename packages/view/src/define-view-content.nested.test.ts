/** @vitest-environment jsdom */
// A defineView element projected as content of another defineView element. jsdom, not happy-dom:
// the outer element's connect-time capture must run before the nested one connects, as in a
// browser, and happy-dom connects an inserted subtree's children before its root.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, freshTag as statebloomFreshTag, mountElement } from '@statebloom/testing';
import { html } from 'lit-html';
import { defineView } from './define-view.js';

const freshTag = (): `${string}-${string}` => statebloomFreshTag('sb-test-view');

afterEach(cleanup);

describe('defineView — declarative content projection (nested element)', () => {
  it('preserves a nested StateBloom (defineView) element projected as content — it keeps rendering itself (AC5)', () => {
    const innerTag = freshTag();
    defineView({
      tag: innerTag,
      state: () => ({}),
      template: () => html`<span class="inner-out">inner</span>`,
    });
    const outerTag = freshTag();
    defineView({
      tag: outerTag,
      state: () => ({}),
      template: (_s, { content }) => html`<div class="host">${content}</div>`,
    });
    const outer = document.createElement(outerTag);
    const inner = document.createElement(innerTag);
    outer.append(inner);
    mountElement(outer, { parent: document.body });
    // `defineView` does not coordinate with the projected element (it is opaque, relocated markup);
    // it keeps working because it is the same live custom-element instance, upgraded and connected
    // like any other DOM.
    expect(outer.querySelector('.host')?.contains(inner)).toBe(true);
    expect(inner.querySelector('.inner-out')?.textContent).toBe('inner');
  });
});
