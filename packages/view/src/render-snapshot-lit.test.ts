// @vitest-environment happy-dom
// Shows that @statebloom/testing's renderSnapshot() drops lit-html's comment-node part markers,
// against a real `defineView`/lit-html subtree. The snapshot tests in accordion.a11y.test.ts /
// toggle-group.a11y.test.ts cannot exercise this: `AccordionElement`/`ToggleGroupElement` are
// hand-written custom elements that never go through lit-html. A tiny counter defined in this file
// is the smallest real `defineView` component with one text interpolation, which is where lit-html
// plants a `<!--?lit$…-->`-shaped comment marker in the live DOM.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { renderSnapshot } from '@statebloom/testing';
import { html } from 'lit-html';
import { defineView } from './define-view.js';
import { signal } from './signals.js';

const HELLO_COUNTER_TAG = 'sb-hello-counter';

function defineHelloCounter(): CustomElementConstructor {
  return defineView({
    tag: HELLO_COUNTER_TAG,
    state: () => ({ count: signal(0) }),
    template: ({ count }) => html`
      <button type="button" @click=${() => count.set(count() + 1)}>count is ${count()}</button>
    `,
  });
}

beforeAll(() => {
  // Idempotent + guarded (defineElement) — see accordion.a11y.test.ts's identical pattern. Registered
  // once here rather than per-`it`, since a second `defineHelloCounter()` call is a same-constructor
  // no-op only across module hot-reloads, not across repeat calls within one test run.
  defineHelloCounter();
});

afterEach(() => {
  document.body.replaceChildren();
});

describe('renderSnapshot vs. a real lit-html subtree (comment-marker drop)', () => {
  it('a lit-rendered subtree really does contain comment nodes (sanity check on the premise)', () => {
    const el = document.createElement(HELLO_COUNTER_TAG);
    document.body.append(el);

    // Walk the live DOM directly (not through renderSnapshot) to confirm lit-html actually left part
    // markers behind under happy-dom — if it didn't, the rest of this file would be proving nothing.
    let sawComment = false;
    const walk = (node: Node): void => {
      for (const child of Array.from(node.childNodes)) {
        if (child.nodeType === Node.COMMENT_NODE) sawComment = true;
        walk(child);
      }
    };
    walk(el);
    expect(sawComment).toBe(true);
  });

  it('renderSnapshot().text() contains no comment-marker noise for the same subtree', () => {
    const el = document.createElement(HELLO_COUNTER_TAG);
    document.body.append(el);

    const text = renderSnapshot(el).text();
    expect(text).not.toContain('<!--');
    expect(text).not.toContain('lit$');
    // lit-html renders the static prefix ("count is ") and the dynamic interpolation ("0") as two
    // separate DOM Text nodes (the comment marker this test file exists to check for sits between
    // them, dropped) — the serializer stays DOM-faithful rather than gluing sibling text nodes back
    // together, so this legitimately shows as two lines, not one merged "count is 0".
    expect(text).toBe(
      ['<sb-hello-counter>', '  <button type="button">', '    "count is"', '    "0"'].join('\n')
    );
  });

  it('clicking (a real re-render) produces a diff of ONLY the changed digit — no per-render comment-marker churn', () => {
    const el = document.createElement(HELLO_COUNTER_TAG);
    document.body.append(el);
    const view = renderSnapshot(el);

    const button = el.querySelector('button');
    if (button === null) throw new Error('expected a button in the hello-counter template');
    button.click();

    const diff = view.diff();
    // Exactly the dynamic text node changes ("0" -> "1"); the static "count is" text node and the
    // button's own line are untouched. If comment markers leaked into the serialization, a re-render
    // (which lit-html implements by reusing/rewriting its internal part markers) would show spurious
    // extra lines here instead of this minimal two-line diff.
    expect(diff).toBe(['-     "0"', '+     "1"'].join('\n'));
    expect(diff).not.toContain('<!--');
    expect(diff).not.toContain('count is'); // the static text node did not change
  });
});
