// Runs in Vitest's default `node` environment, with no DOM. Adopter component modules call
// `defineView({ tag })` at module scope (every README/AGENT_GUIDE example does), so importing one
// during SSR or from a node-environment test executes that call without a DOM.
import { describe, expect, it } from 'vitest';
import { defineElement } from './define-element.js';
import { defineView, html } from './view.js';

describe('defineView without a DOM', () => {
  it('imports every entry point without a DOM', async () => {
    expect(typeof HTMLElement).toBe('undefined');
    const outcomes: Record<string, string> = {};
    // Dynamic on purpose: each entry point's own module evaluation is what is under test, one
    // outcome per entry rather than the whole file failing on the first throwing import.
    for (const [name, load] of [
      ['.', () => import('./index.js')],
      ['./view', () => import('./view.js')],
      ['./signals', () => import('./signals.js')],
      ['./forms', () => import('./forms/index.js')],
      ['./overlays', () => import('./overlays/index.js')],
      ['./latency-budget', () => import('./latency-budget.js')],
    ] as const) {
      try {
        await load();
        outcomes[name] = 'ok';
      } catch (error) {
        outcomes[name] = String(error);
      }
    }
    expect(outcomes).toEqual({
      '.': 'ok',
      './view': 'ok',
      './signals': 'ok',
      './forms': 'ok',
      './overlays': 'ok',
      './latency-budget': 'ok',
    });
  });

  it('treats a module-scope defineView call as an inert no-op', () => {
    // What `import './my-card.js'` executes on the server.
    const Card = defineView({
      tag: 'zz-node-view',
      state: () => ({}),
      template: () => html`<p>x</p>`,
    });
    // Constructing it is a real use of the element, which needs a DOM: a named, actionable error.
    expect(() => new Card()).toThrow(/defineView\("zz-node-view"\).*no DOM/);
  });

  it('still validates the definition without a DOM', () => {
    expect(() =>
      defineView({
        tag: 'zz-node-bad',
        props: { content: '' },
        state: () => ({}),
        template: () => html`<p>x</p>`,
      })
    ).toThrow(/reserved input name/);
  });

  it('makes defineElement a no-op without a custom-element registry', () => {
    expect(() =>
      defineElement('zz-node-element', class {} as unknown as CustomElementConstructor)
    ).not.toThrow();
  });
});
