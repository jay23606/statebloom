// @vitest-environment happy-dom
// Node only: these switch `NODE_ENV` at run time, which a browser bundle has fixed at build time.
// defineView's declared custom-event and CSS-state channels.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, freshTag as statebloomFreshTag, mountElement } from '@statebloom/testing';
import { html } from 'lit-html';
import { defineView, eventType } from './define-view.js';
import { withNodeEnv } from './environment.test.support.js';

const freshTag = (): `${string}-${string}` => statebloomFreshTag('sb-test-view');

// Fixtures connect through `mountElement(el, { parent: document.body })` so `cleanup()` removes
// them — see define-view.test.ts's header for why.
afterEach(cleanup);

/** A connected container the element under test mounts into, so an event listener for a bubbling
 * event can be attached to something `cleanup()` removes (never to `document.body` itself, which
 * survives the test and would leak the listener into every sibling suite). */
function mountedContainer(): HTMLElement {
  const container = document.createElement('div');
  mountElement(container, { parent: document.body });
  return container;
}

describe('defineView — declared events', () => {
  it('warns and does not dispatch, instead of throwing, when emitting an undeclared event in production', () => {
    const tag = freshTag();
    defineView({
      tag,
      events: { declared: eventType() },
      state: () => ({}),
      template: () => html`<i></i>`,
    });
    const container = mountedContainer();
    const el = document.createElement(tag);
    container.append(el);
    const seen: Event[] = [];
    container.addEventListener('undeclared', (event) => seen.push(event));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      withNodeEnv('production', () => {
        expect(() =>
          (el as unknown as { emit: (type: string) => boolean }).emit('undeclared')
        ).not.toThrow();
      });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(seen).toHaveLength(0);
    } finally {
      warn.mockRestore();
    }
  });
});
