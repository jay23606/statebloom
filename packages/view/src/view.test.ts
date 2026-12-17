// @vitest-environment happy-dom
// Behavioral proof for the lean `@statebloom/view/view` entry point. Every import below comes from
// `./view.js` only (never `./index.js` or any other sibling module directly): an external consumer
// that imports defineView/html/signal only from @statebloom/view/view can define a custom element,
// render it, and update it reactively, exercised as a real DOM test rather than asserted from the
// module graph alone. `pnpm check:create-statebloom-nobuild` proves the built entry's graph never
// reaches `@floating-ui/dom`/`motion`; this file proves the curated surface is sufficient to author
// a working component, mirroring `define-view.test.ts`'s first three cases against the root export.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, freshTag as statebloomFreshTag, mountElement } from '@statebloom/testing';
import {
  batch,
  computed,
  createRef,
  cx,
  defineView,
  effect,
  fromObject,
  html,
  keyedRepeat,
  live,
  onCleanup,
  readonly,
  ref,
  signal,
  untrack,
} from './view.js';

const freshTag = (): `${string}-${string}` => statebloomFreshTag('sb-view-entry-test');

afterEach(() => {
  cleanup();
});

describe('@statebloom/view/view', () => {
  it('defineView + html + signal render into the element light DOM on connect', () => {
    const tag = freshTag();
    defineView({
      tag,
      state: () => ({ count: signal(5) }),
      template: ({ count }) => html`<span class="v">count is ${count()}</span>`,
    });
    const el = document.createElement(tag);
    mountElement(el, { parent: document.body });
    expect(el.querySelector('.v')?.textContent).toBe('count is 5');
  });

  it('re-renders reactively when a signal read in the template is written', () => {
    const tag = freshTag();
    const count = signal(0);
    defineView({
      tag,
      state: () => ({ count }),
      template: ({ count }) =>
        html`<button @click=${() => count.set(count() + 1)}>${count()}</button>`,
    });
    const el = document.createElement(tag);
    mountElement(el, { parent: document.body });
    expect(el.querySelector('button')?.textContent).toBe('0');

    el.querySelector('button')?.dispatchEvent(new Event('click', { bubbles: true }));
    expect(el.querySelector('button')?.textContent).toBe('1');
  });

  it('computed derives from a written signal without a separate re-subscription', () => {
    const tag = freshTag();
    defineView({
      tag,
      state: () => {
        const count = signal(1);
        const doubled = computed(() => count() * 2);
        return { count, doubled };
      },
      template: ({ count, doubled }) => html`<span class="d">${count()} -> ${doubled()}</span>`,
    });
    const el = document.createElement(tag);
    mountElement(el, { parent: document.body });
    expect(el.querySelector('.d')?.textContent).toBe('1 -> 2');
  });

  it('keyedRepeat/createRef/ref/fromObject/cx are usable together from the view entry alone', () => {
    const tag = freshTag();
    defineView({
      tag,
      state: () => ({
        items: signal([1, 2, 3]),
        listRef: createRef<HTMLUListElement>(),
        flags: fromObject({ active: true }),
      }),
      template: ({ items, listRef, flags }) => html`
        <ul ${ref(listRef)} class=${cx('list', flags.active() && 'is-active')}>
          ${keyedRepeat(
            items(),
            (n) => n,
            (n) => html`<li>${n}</li>`
          )}
        </ul>
      `,
    });
    const el = document.createElement(tag);
    mountElement(el, { parent: document.body });

    const list = el.querySelector('ul');
    expect(list?.className).toBe('list is-active');
    expect(list?.children).toHaveLength(3);
    expect(list?.textContent?.trim()).toBe('123');
  });

  it('live keeps a checkbox in step with its signal after the user changes it', () => {
    const tag = freshTag();
    const checked = signal(true);
    defineView({
      tag,
      state: () => ({ checked }),
      template: ({ checked }) => html`<input type="checkbox" .checked=${live(checked())} />`,
    });
    const el = document.createElement(tag);
    mountElement(el, { parent: document.body });
    const box = el.querySelector('input');
    if (box === null) throw new Error('no checkbox rendered');

    // The user unchecks it, then the app re-asserts `true`: `live` compares against the element.
    box.checked = false;
    checked.set(false);
    checked.set(true);
    expect(box.checked).toBe(true);
  });

  it('untrack, batch, onCleanup and readonly work from the view entry alone', () => {
    const a = signal(1);
    const b = signal(1);
    const runs: number[] = [];
    const cleanups: number[] = [];
    const dispose = effect(() => {
      const sum = a() + untrack(() => b());
      runs.push(sum);
      onCleanup(() => cleanups.push(sum));
    });
    b.set(5); // read under untrack: no re-run
    batch(() => {
      a.set(2);
      a.set(3);
    }); // one re-run for both writes
    dispose();
    expect(runs).toEqual([2, 8]);
    expect(cleanups).toEqual([2, 8]);

    const view = readonly(a);
    expect(view()).toBe(3);
    expect('set' in view).toBe(false);
  });
});
