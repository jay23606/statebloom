// @vitest-environment happy-dom
// Coverage for the curated template directives (`keyedRepeat`, `ref`/`createRef`, `styleProperties`). Mirrors
// render.test.ts's style for the batching assertions (a dependent effect must flush exactly once).
import { describe, expect, it } from 'vitest';
import { html } from 'lit-html';
import { effect, signal } from './signals.js';
import { render } from './render.js';
import {
  createRef,
  keyedRepeat,
  ref,
  styleProperties,
  type StyleProperties,
} from './template-directives.js';

interface Row {
  readonly id: string;
  readonly label: string;
}

describe('keyedRepeat', () => {
  it('flushes a dependent effect exactly once for two signal.set() calls inside a @click handler on a keyedRepeat item (AC6)', () => {
    const a = signal(0);
    const b = signal(0);
    const effectRuns: number[] = [];
    effect(() => {
      a();
      b();
      effectRuns.push(1);
    });
    effectRuns.length = 0;

    const rows: Row[] = [
      { id: 'x', label: 'X' },
      { id: 'y', label: 'Y' },
    ];
    const container = document.createElement('div');
    render(
      html`<ul>
        ${keyedRepeat(
          rows,
          (row) => row.id,
          (row) =>
            html`<li
              @click=${() => {
                a.set(row.id.length);
                b.set(row.id.length);
              }}
            >
              ${row.label}
            </li>`
        )}
      </ul>`,
      container
    );

    const secondItem = container.querySelectorAll('li')[1];
    secondItem?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(effectRuns).toHaveLength(1);
    expect(a()).toBe(1);
    expect(b()).toBe(1);
  });

  it('still auto-batches a @event handler nested inside a further nested TemplateResult within a keyedRepeat item', () => {
    const a = signal(0);
    const b = signal(0);
    const effectRuns: number[] = [];
    effect(() => {
      a();
      b();
      effectRuns.push(1);
    });
    effectRuns.length = 0;

    const rows: Row[] = [{ id: 'only', label: 'Only' }];
    const container = document.createElement('div');
    render(
      html`<ul>
        ${keyedRepeat(
          rows,
          (row) => row.id,
          (row) =>
            html`<li>
              ${html`<button
                @click=${() => {
                  a.set(1);
                  b.set(1);
                }}
              >
                ${row.label}
              </button>`}
            </li>`
        )}
      </ul>`,
      container
    );

    container.querySelector('button')?.click();
    expect(effectRuns).toHaveLength(1);
    expect(a()).toBe(1);
    expect(b()).toBe(1);
  });

  it('does not mutate the item template callback or its returned TemplateResult', () => {
    const fn = (): void => {};
    let capturedTemplate: unknown;
    const rows: Row[] = [{ id: 'a', label: 'A' }];
    const container = document.createElement('div');
    render(
      html`<ul>
        ${keyedRepeat(
          rows,
          (row) => row.id,
          (row) => {
            const t = html`<li @click=${fn}>${row.label}</li>`;
            capturedTemplate = t;
            return t;
          }
        )}
      </ul>`,
      container
    );
    expect((capturedTemplate as { values: readonly unknown[] }).values[0]).toBe(fn);
  });

  it('reorders DOM by key instead of recreating it — the exact same <input> element is reused across the move, not a freshly created lookalike (identity/focus preservation)', () => {
    const items = signal<Row[]>([
      { id: 'a', label: 'Alpha' },
      { id: 'b', label: 'Beta' },
      { id: 'c', label: 'Gamma' },
    ]);
    const container = document.createElement('div');
    document.body.append(container);
    try {
      const draw = (): void => {
        render(
          html`<ul>
            ${keyedRepeat(
              items(),
              (row) => row.id,
              (row) => html`<li data-id=${row.id}><input data-id=${row.id} /></li>`
            )}
          </ul>`,
          container
        );
      };
      effect(draw);

      const betaInput = container.querySelector<HTMLInputElement>('input[data-id="b"]');
      expect(betaInput).not.toBeNull();
      betaInput?.focus();
      expect(document.activeElement).toBe(betaInput);
      // A custom expando, set directly on the live node — a second, independent proof (beyond `toBe`
      // reference equality below) that whatever ends up at this position after the reorder is the
      // exact same object, not a fresh element that merely matches by attribute.
      (betaInput as HTMLInputElement & { __marker?: string }).__marker = 'same-node';

      // Reverse the array — "b" moves from the middle to the middle still, but "a"/"c" swap ends,
      // exercising the reconciler's move path. The same <input> DOM node (not a freshly created one)
      // must still be at this position afterward, proving lit-html's real repeat() reused it by key
      // instead of lit-html's own plain `.map()` array-diffing (which reuses parts positionally, not
      // by identity, and would not guarantee this for a reordered list).
      items.set([...items.peek()].reverse());

      const betaInputAfter = container.querySelector<HTMLInputElement>('input[data-id="b"]');
      expect(betaInputAfter).toBe(betaInput);
      expect((betaInputAfter as (HTMLInputElement & { __marker?: string }) | null)?.__marker).toBe(
        'same-node'
      );
      // This does not assert that `document.activeElement` survives the move: happy-dom resets
      // `activeElement` on any `insertBefore`/`appendChild` reparent, even of the currently-focused
      // node itself (verified directly against the installed happy-dom: moving the exact same,
      // still-connected, still-focusable <input> via `insertBefore` drops `document.activeElement`
      // there, unlike a real browser, where `insertBefore`-ing the focused node does not blur it).
      // The `toBe`/`__marker` identity checks above are the real, environment-independent proof of
      // "same DOM node, not recreated" that focus preservation in a real browser actually rests on.

      const ids = [...container.querySelectorAll('li')].map((li) => li.dataset['id']);
      expect(ids).toEqual(['c', 'b', 'a']);
    } finally {
      container.remove();
    }
  });

  it('renders an empty list as no items and repopulates correctly afterward', () => {
    const items = signal<Row[]>([{ id: 'only', label: 'Only' }]);
    const container = document.createElement('div');
    const draw = (): void => {
      render(
        html`<ul>
          ${keyedRepeat(
            items(),
            (row) => row.id,
            (row) => html`<li>${row.label}</li>`
          )}
        </ul>`,
        container
      );
    };
    effect(draw);
    expect(container.querySelectorAll('li')).toHaveLength(1);

    items.set([]);
    expect(container.querySelectorAll('li')).toHaveLength(0);

    items.set([{ id: 'again', label: 'Again' }]);
    expect(container.querySelector('li')?.textContent).toBe('Again');
  });
});

describe('ref / createRef', () => {
  it('captures the element on render via a Ref object', () => {
    const inputRef = createRef<HTMLInputElement>();
    const container = document.createElement('div');
    render(html`<input ${ref(inputRef)} />`, container);
    expect(inputRef.value).toBe(container.querySelector('input'));
  });

  it('clears the ref (undefined) once the referenced element stops being rendered', () => {
    const show = signal(true);
    const inputRef = createRef<HTMLInputElement>();
    const container = document.createElement('div');
    const draw = (): void => {
      render(show() ? html`<input ${ref(inputRef)} />` : html`<span>gone</span>`, container);
    };
    effect(draw);
    expect(inputRef.value).toBeInstanceOf(HTMLInputElement);

    show.set(false);
    expect(inputRef.value).toBeUndefined();
  });

  it('supports a callback ref, called with the element then with undefined on removal', () => {
    const seen: Array<Element | undefined> = [];
    const show = signal(true);
    const container = document.createElement('div');
    const draw = (): void => {
      render(
        show() ? html`<input ${ref((el) => seen.push(el))} />` : html`<span>gone</span>`,
        container
      );
    };
    effect(draw);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toBeInstanceOf(HTMLInputElement);

    show.set(false);
    expect(seen).toHaveLength(2);
    expect(seen[1]).toBeUndefined();
  });
});

describe('styleProperties', () => {
  const box = (properties: StyleProperties) => html`<div ${styleProperties(properties)}></div>`;

  it('sets every property through the CSSOM within the render that creates the element', () => {
    const container = document.createElement('div');
    render(box({ width: '40%', 'inset-inline-start': '10%', '--fill': '3' }), container);
    const el = container.firstElementChild as HTMLElement;
    expect(el.style.getPropertyValue('width')).toBe('40%');
    expect(el.style.getPropertyValue('inset-inline-start')).toBe('10%');
    expect(el.style.getPropertyValue('--fill')).toBe('3');
  });

  it('updates a changed value on the same element', () => {
    const container = document.createElement('div');
    render(box({ width: '40%' }), container);
    const el = container.firstElementChild as HTMLElement;
    render(box({ width: '75%' }), container);
    expect(container.firstElementChild).toBe(el);
    expect(el.style.getPropertyValue('width')).toBe('75%');
  });

  it('clears a property that becomes undefined or leaves the map, and leaves properties it never set', () => {
    const container = document.createElement('div');
    render(box({ left: '10%', top: '5px', width: '40%' }), container);
    const el = container.firstElementChild as HTMLElement;
    el.style.setProperty('color', 'red');

    render(box({ left: undefined, width: '40%' }), container);
    expect(el.style.getPropertyValue('left')).toBe('');
    expect(el.style.getPropertyValue('top')).toBe('');
    expect(el.style.getPropertyValue('width')).toBe('40%');
    expect(el.style.getPropertyValue('color')).toBe('red');

    // A property cleared once is set again when it comes back.
    render(box({ left: '20%' }), container);
    expect(el.style.getPropertyValue('left')).toBe('20%');
    expect(el.style.getPropertyValue('width')).toBe('');
    expect(el.style.getPropertyValue('color')).toBe('red');
  });

  it('throws when bound anywhere but element position', () => {
    const container = document.createElement('div');
    expect(() =>
      render(html`<div title=${styleProperties({ width: '1px' })}></div>`, container)
    ).toThrow(/element position/);
  });
});
