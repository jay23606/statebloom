// @vitest-environment happy-dom
// One parent commit that changes k props of a `defineView` child must render that child once, with
// the consistent prop set. lit commits one property part at a time and each `el.prop = x` is a
// signal write; outside a signals flush each write would flush on its own, rendering the child k
// times with k-1 torn combinations. `render()` commits inside `batch()` to prevent that.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, freshTag, mountElement } from '@statebloom/testing';
import { html } from 'lit-html';
import { defineView } from './define-view.js';
import { MountHost } from './reactive-controller.js';
import { render } from './render.js';
import { signal } from './signals.js';

afterEach(cleanup);

/** A child with three props whose template logs the tuple it saw; returns the strings of
 * `<tag .min=${} .max=${} .value=${}></tag>` for a runtime-chosen tag name. */
function defineRangeChild(seen: string[]): TemplateStringsArray {
  const tag = freshTag('sb-test-range');
  defineView({
    tag,
    props: { min: 0, max: 10, value: 5 },
    state: () => ({}),
    template: (_state, { min, max, value }) => {
      seen.push(`${min()}<=${value()}<=${max()}`);
      return html`<span>${value()}</span>`;
    },
  });
  const parts = [`<${tag} .min=`, ` .max=`, ` .value=`, `></${tag}>`];
  return Object.assign(parts, { raw: parts }) as unknown as TemplateStringsArray;
}

describe('render() commits as one batch', () => {
  it('a plain render() call re-renders the child once, never with a torn prop set ', () => {
    const seen: string[] = [];
    const child = defineRangeChild(seen);
    const container = document.createElement('div');
    mountElement(container, { parent: document.body });
    render(html(child, 0, 10, 5), container);
    seen.length = 0;

    render(html(child, 100, 200, 150), container);

    expect(seen).toEqual(['100<=150<=200']); // 3 changed props → 1 render
  });

  it('a defineView parent with a deferred `schedule` re-renders the child once per commit ', () => {
    const seen: string[] = [];
    const child = defineRangeChild(seen);
    const range = signal({ min: 0, max: 10, value: 5 });
    const queued: Array<() => void> = [];
    const parentTag = freshTag('sb-test-range-parent');
    defineView({
      tag: parentTag,
      state: () => ({}),
      schedule: (flush) => {
        queued.push(flush); // stands in for requestAnimationFrame
      },
      template: () => {
        const r = range();
        return html(child, r.min, r.max, r.value);
      },
    });
    mountElement(document.createElement(parentTag), { parent: document.body });
    for (const flush of queued.splice(0)) flush();
    seen.length = 0;

    range.set({ min: 100, max: 200, value: 150 });
    for (const flush of queued.splice(0)) flush(); // the frame

    expect(seen).toEqual(['100<=150<=200']); //
  });

  it('a MountHost flush re-renders the child once', () => {
    const seen: string[] = [];
    const child = defineRangeChild(seen);
    const container = document.createElement('div');
    mountElement(container, { parent: document.body });
    let range = { min: 0, max: 10, value: 5 };
    const host = new MountHost(() => {
      render(html(child, range.min, range.max, range.value), container);
    });
    host.connect();
    seen.length = 0;

    range = { min: 100, max: 200, value: 150 };
    host.requestUpdate();

    expect(seen).toEqual(['100<=150<=200']); //
    host.disconnect();
  });
});
