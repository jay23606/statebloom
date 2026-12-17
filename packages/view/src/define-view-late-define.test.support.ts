// Test-only scenario shared by `define-view-late-define.test.ts` (happy-dom) and
// `define-view-late-define.browser.test.ts` (real engines): one `defineView` element created,
// defined and connected in a given order, recording every lifecycle callback the platform fires and
// every step of the runtime's connect path, then one signal change and what it rendered. The
// `.test.` in the name keeps the compiled file out of the published package (`files`:
// `!dist/**/*.test.*`), and the name does not match Vitest's `*.test.ts` include.
import { html } from 'lit-html';
import { defineView } from './define-view.js';
import { signal } from './signals.js';

export type LifecycleStep = 'connect' | 'create' | 'define';

export interface LifecycleOrder {
  /** The events the specification gives this order (see `LifecycleRecord.events`). */
  readonly spec: readonly string[];
  readonly steps: readonly LifecycleStep[];
}

// Per the specification, the element gets one `connectedCallback`: the DOM insertion steps either
// enqueue it (the element is already custom) or try to upgrade, and the upgrade enqueues it for a
// connected element. So one connect, one render effect, one render per change.
const CONNECTED_ONCE = [
  'connectedCallback',
  'state',
  'template',
  'commit',
  'hostConnected',
  '> change',
  'template',
  'commit',
  'disconnectedCallback',
  'hostDisconnected',
];

/** The orders under test; define, create, connect is the normal one. */
export const LIFECYCLE_ORDERS: readonly LifecycleOrder[] = [
  {
    steps: ['define', 'create', 'connect'],
    spec: ['> define', '> create', 'constructor', '> connect', ...CONNECTED_ONCE],
  },
  {
    steps: ['create', 'define', 'connect'],
    spec: ['> create', '> define', '> connect', 'constructor', ...CONNECTED_ONCE],
  },
  {
    steps: ['create', 'connect', 'define'],
    spec: ['> create', '> connect', '> define', 'constructor', ...CONNECTED_ONCE],
  },
];

export interface LifecycleRecord {
  /** `> step` markers, then what ran: `constructor`, `connectedCallback`, `disconnectedCallback`,
   * `state`, `hostConnected`, `hostDisconnected`, `template` and `commit` (`hostUpdated`). */
  readonly events: readonly string[];
  /** `template()` runs and commits caused by one signal change after the last step. */
  readonly perChange: { readonly commits: number; readonly renders: number };
}

type ViewCallbacks = HTMLElement & { connectedCallback(): void; disconnectedCallback(): void };

/**
 * Run `steps` for a fresh `tag`. The definition's class is registered through a subclass that
 * records the platform's constructor and connection callbacks, so the record shows what the
 * engine invoked, not only what the runtime did with it. Leaves the element disconnected.
 */
export function recordLifecycle(
  steps: readonly LifecycleStep[],
  tag: `${string}-${string}`
): LifecycleRecord {
  const events: string[] = [];
  const count = signal(0);
  let el: HTMLElement | undefined;

  const define = (): void => {
    const registry = customElements;
    const register = registry.define;
    registry.define = (name, ctor, options) => {
      const Base = ctor as unknown as new () => ViewCallbacks;
      class Recorded extends Base {
        constructor() {
          super();
          events.push('constructor');
        }

        override connectedCallback(): void {
          events.push('connectedCallback');
          super.connectedCallback();
        }

        override disconnectedCallback(): void {
          events.push('disconnectedCallback');
          super.disconnectedCallback();
        }
      }
      register.call(registry, name, Recorded, options);
    };
    try {
      defineView({
        tag,
        state: (_props, host) => {
          events.push('state');
          host.addController({
            hostConnected: () => events.push('hostConnected'),
            hostDisconnected: () => events.push('hostDisconnected'),
            hostUpdated: () => events.push('commit'),
          });
          return { count };
        },
        template: ({ count }) => {
          events.push('template');
          return html`<i>${count()}</i>`;
        },
      });
    } finally {
      registry.define = register;
    }
  };

  for (const step of steps) {
    events.push(`> ${step}`);
    if (step === 'define') define();
    else if (step === 'create') el = document.createElement(tag);
    else if (el !== undefined) document.body.append(el);
  }
  events.push('> change');
  const changeStart = events.length;
  count.set(1);
  const changed = events.slice(changeStart);
  el?.remove();
  return {
    events,
    perChange: {
      commits: changed.filter((e) => e === 'commit').length,
      renders: changed.filter((e) => e === 'template').length,
    },
  };
}
