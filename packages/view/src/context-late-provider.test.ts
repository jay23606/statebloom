/** @vitest-environment jsdom */
// A `context-request` made before any provider can answer it. The canonical case is a
// compound part whose tag is defined before its Root's: the part upgrades and requests while the
// Root is still an undefined element, so nothing answers, and the part must join the Root once the
// Root's tag is defined and it starts providing. Covered here: each ordering in which a part can
// connect relative to its Root, nearest-provider-wins when providers arrive late, cleanup of a
// request that is never answered, shadow-root crossing, the cost to a document with nothing
// pending, and the `context-provider` announcement `@lit/context`'s `ContextRoot` replays on.
// jsdom, not happy-dom: these cases depend on upgrade and connect order, and happy-dom upgrades
// nested instances of a tag inner-first and connects an inserted subtree's children before its
// root, where browsers (and jsdom) follow tree order. The real-browser check of the canonical case
// is `scripts/native-upgrade-conformance/`.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CompoundHostElement } from './compound-host-element.js';
import {
  ContextConsumer,
  ContextProvider,
  createContext,
  type Context,
  type ContextConsumerOptions,
  type ContextValueSource,
} from './context.js';
import { MountHost } from './reactive-controller.js';
import { signal } from './signals.js';

let tagSeq = 0;
const freshTag = (kind: string): `${string}-${string}` => `sb-late-${kind}-${(tagSeq += 1)}`;

/** Let a provider announcement's queued work run before asserting. */
const flushMicrotasks = (): Promise<void> => Promise.resolve();

/** A part element: records every value its consumer receives. */
interface RecordingPart extends HTMLElement {
  readonly received: unknown[];
}

/** A compound part shaped like the shipped ones: a consumer attached in the constructor, requested
 * from `connectedCallback`. One-shot unless `options.subscribe`. */
function partClass(
  ctx: Context<unknown>,
  options: ContextConsumerOptions = {}
): CustomElementConstructor {
  return class extends CompoundHostElement implements RecordingPart {
    readonly received: unknown[] = [];

    constructor() {
      super();
      new ContextConsumer(
        this,
        () => this,
        ctx,
        (value) => this.received.push(value),
        options
      );
    }

    connectedCallback(): void {
      this.connectHost();
    }

    disconnectedCallback(): void {
      this.disconnectHost();
    }
  };
}

/** A compound Root shaped like the shipped ones: it creates its provider on its first connect,
 * before `connectHost()`. Provides `source`, or its own `id` when there is none. */
function rootClass(
  ctx: Context<unknown>,
  source?: ContextValueSource<unknown>
): CustomElementConstructor {
  return class extends CompoundHostElement {
    #providing = false;

    connectedCallback(): void {
      if (!this.#providing) {
        this.#providing = true;
        new ContextProvider(this, () => this, ctx, source ?? this.id);
      }
      this.connectHost();
    }

    disconnectedCallback(): void {
      this.disconnectHost();
    }
  };
}

/** A host that connects like a Root but provides nothing until a test attaches a provider. */
class BareHost extends CompoundHostElement {
  connectedCallback(): void {
    this.connectHost();
  }

  disconnectedCallback(): void {
    this.disconnectHost();
  }
}
const BARE_HOST_TAG = freshTag('bare-host');
customElements.define(BARE_HOST_TAG, BareHost);

/** The part `selector` matches under `root`; throws when there is none. */
const part = (root: ParentNode, selector = '[data-part]'): RecordingPart => {
  const el = root.querySelector(selector);
  if (el === null) throw new Error(`no part matches ${selector}`);
  return el as RecordingPart;
};

/** Tracks every `context-provider` listener added to or removed from any target from now on, so a
 * test can tell whether one is still installed. Restored by the `afterEach` below. */
function trackProviderListeners(): { outstanding: () => number } {
  const live = new Set<EventListenerOrEventListenerObject>();
  const originalAdd = EventTarget.prototype.addEventListener;
  const originalRemove = EventTarget.prototype.removeEventListener;
  vi.spyOn(EventTarget.prototype, 'addEventListener').mockImplementation(function (
    this: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: AddEventListenerOptions | boolean
  ) {
    if (type === 'context-provider' && listener !== null) live.add(listener);
    originalAdd.call(this, type, listener, options);
  });
  vi.spyOn(EventTarget.prototype, 'removeEventListener').mockImplementation(function (
    this: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: EventListenerOptions | boolean
  ) {
    if (type === 'context-provider' && listener !== null) live.delete(listener);
    originalRemove.call(this, type, listener, options);
  });
  return { outstanding: () => live.size };
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('the orderings in which a part can connect relative to its Root', () => {
  it('a part defined and connected before its Root tag is defined joins the Root once it is, exactly once', async () => {
    const ctx = createContext<unknown>(Symbol('late-root'));
    const rootTag = freshTag('root');
    const partTag = freshTag('part');
    document.body.innerHTML = `<${rootTag} id="r"><${partTag} data-part></${partTag}></${rootTag}>`;

    customElements.define(partTag, partClass(ctx));
    const p = part(document.body);
    expect(p.received).toEqual([]); // nothing to answer yet

    customElements.define(rootTag, rootClass(ctx)); // upgrades the Root already in the document
    await flushMicrotasks();
    expect(p.received).toEqual(['r']);

    // A later provider announcement covering the part does not deliver a second time.
    const other = new MountHost(() => {});
    new ContextProvider(other, () => document.body, ctx, 'other');
    other.connect();
    await flushMicrotasks();
    expect(p.received).toEqual(['r']);
  });

  // Both tags defined: a connected part pending under no Root, then moved into a Root that is not
  // yet connected. The move disconnects the part, so the Root's connect answers it on the normal
  // path. Passes before the fix too; it pins that a part that once went unanswered is not answered
  // twice when the ordinary path answers it later.
  it('a part inserted before its Root is connected joins on the Root connect, once', async () => {
    const ctx = createContext<unknown>(Symbol('late-root'));
    const rootTag = freshTag('root');
    const partTag = freshTag('part');
    customElements.define(rootTag, rootClass(ctx));
    customElements.define(partTag, partClass(ctx));

    const wrapper = document.createElement('div');
    wrapper.innerHTML = `<${partTag} data-part></${partTag}>`;
    document.body.append(wrapper);
    const p = part(wrapper);
    expect(p.received).toEqual([]);

    const root = document.createElement(rootTag);
    root.id = 'r';
    root.append(wrapper);
    document.body.append(root);
    await flushMicrotasks();
    expect(p.received).toEqual(['r']);
  });

  // Passes before the fix: removing the Root disconnects its parts, and inserting them into a
  // defined, connected Root answers them on reconnect. Pinned as the baseline the next case extends.
  it('parts of a removed Root join a different, defined Root inserted around them', async () => {
    const ctx = createContext<unknown>(Symbol('late-root'));
    const rootTag = freshTag('root');
    const partTag = freshTag('part');
    customElements.define(rootTag, rootClass(ctx));
    customElements.define(partTag, partClass(ctx));
    document.body.innerHTML = `<${rootTag} id="a"><${partTag} data-part></${partTag}></${rootTag}>`;
    const first = document.getElementById('a') as HTMLElement;
    const p = part(first);
    expect(p.received).toEqual(['a']);

    first.remove();
    const second = document.createElement(rootTag);
    second.id = 'b';
    second.append(...first.childNodes);
    document.body.append(second);
    await flushMicrotasks();
    expect(p.received).toEqual(['a', 'b']);
  });

  it('parts of a removed Root join a different Root whose tag is defined after it was inserted around them', async () => {
    const ctx = createContext<unknown>(Symbol('late-root'));
    const firstTag = freshTag('root');
    const secondTag = freshTag('root');
    const partTag = freshTag('part');
    customElements.define(firstTag, rootClass(ctx));
    customElements.define(partTag, partClass(ctx));
    document.body.innerHTML = `<${firstTag} id="a"><${partTag} data-part></${partTag}></${firstTag}>`;
    const first = document.getElementById('a') as HTMLElement;
    const p = part(first);

    first.remove();
    const second = document.createElement(secondTag); // not defined yet
    second.id = 'b';
    second.append(...first.childNodes);
    document.body.append(second);
    expect(p.received).toEqual(['a']);

    customElements.define(secondTag, rootClass(ctx));
    await flushMicrotasks();
    expect(p.received).toEqual(['a', 'b']);
  });

  // Passes before the fix: a move is a disconnect and a reconnect, and the reconnect requests anew.
  it('a part moved from one Root to another joins the second', async () => {
    const ctx = createContext<unknown>(Symbol('late-root'));
    const rootTag = freshTag('root');
    const partTag = freshTag('part');
    customElements.define(rootTag, rootClass(ctx));
    customElements.define(partTag, partClass(ctx));
    document.body.innerHTML = `<${rootTag} id="a"><${partTag} data-part></${partTag}></${rootTag}><${rootTag} id="b"></${rootTag}>`;
    const p = part(document.body);
    expect(p.received).toEqual(['a']);

    (document.getElementById('b') as HTMLElement).append(p);
    await flushMicrotasks();
    expect(p.received).toEqual(['a', 'b']);
  });

  it('a provider attached to an already-connected Root after its parts requested answers them', async () => {
    const ctx = createContext<unknown>(Symbol('late-provider'));
    const partTag = freshTag('part');
    customElements.define(partTag, partClass(ctx));
    document.body.innerHTML = `<${BARE_HOST_TAG}><${partTag} data-part></${partTag}></${BARE_HOST_TAG}>`;
    const root = document.querySelector(BARE_HOST_TAG) as BareHost;
    const p = part(root);
    expect(p.received).toEqual([]);

    new ContextProvider(root, () => root, ctx, 'late'); // attached while the host is connected
    await flushMicrotasks();
    expect(p.received).toEqual(['late']);
  });

  it('a MountHost consumer is answered by a provider connected after it requested', async () => {
    const ctx = createContext<string>(Symbol('late-mount'));
    const container = document.createElement('div');
    const child = document.createElement('div');
    container.append(child);
    document.body.append(container);

    const received = vi.fn();
    const consumerHost = new MountHost(() => {});
    new ContextConsumer(consumerHost, () => child, ctx, received);
    consumerHost.connect();
    expect(received).not.toHaveBeenCalled();

    const providerHost = new MountHost(() => {});
    new ContextProvider(providerHost, () => container, ctx, 'dark');
    providerHost.connect();
    await flushMicrotasks();
    expect(received).toHaveBeenCalledExactlyOnceWith('dark', undefined);
  });
});

describe('a part that joined late behaves like one connected afterwards', () => {
  it('a subscribing part receives every later update, as a part connected after the Root does', async () => {
    const ctx = createContext<unknown>(Symbol('late-subscribe'));
    const value = signal('one');
    const rootTag = freshTag('root');
    const partTag = freshTag('part');
    document.body.innerHTML = `<${rootTag}><${partTag} data-part id="early"></${partTag}></${rootTag}>`;
    customElements.define(partTag, partClass(ctx, { subscribe: true }));
    customElements.define(rootTag, rootClass(ctx, value));
    await flushMicrotasks();

    const root = document.querySelector(rootTag) as HTMLElement;
    const later = document.createElement(partTag) as RecordingPart;
    root.append(later);
    value.set('two');

    const early = part(document.body, '#early');
    expect(early.received).toEqual(['one', 'two']);
    expect(later.received).toEqual(['one', 'two']);
  });

  it('is answered once when several providers announce in the same task, by the nearest', async () => {
    const ctx = createContext<string>(Symbol('late-pair'));
    const outer = document.createElement('div');
    const inner = document.createElement('div');
    const leaf = document.createElement('div');
    outer.append(inner);
    inner.append(leaf);
    document.body.append(outer);

    const received = vi.fn();
    const consumerHost = new MountHost(() => {});
    new ContextConsumer(consumerHost, () => leaf, ctx, received);
    consumerHost.connect();

    const outerHost = new MountHost(() => {});
    new ContextProvider(outerHost, () => outer, ctx, 'OUTER');
    outerHost.connect();
    const innerHost = new MountHost(() => {});
    new ContextProvider(innerHost, () => inner, ctx, 'INNER');
    innerHost.connect();
    await flushMicrotasks();

    expect(received).toHaveBeenCalledExactlyOnceWith('INNER', undefined);
  });

  it('nested Roots of one tag, defined after their parts, each answer their own parts', async () => {
    const ctx = createContext<unknown>(Symbol('late-nested'));
    const rootTag = freshTag('root');
    const partTag = freshTag('part');
    document.body.innerHTML = `
      <${rootTag} id="outer">
        <${partTag} id="outer-part"></${partTag}>
        <${rootTag} id="inner"><${partTag} id="inner-part"></${partTag}></${rootTag}>
      </${rootTag}>`;
    customElements.define(partTag, partClass(ctx));
    // One `define` upgrades both Roots in tree order: the outer one provides first.
    customElements.define(rootTag, rootClass(ctx));
    await flushMicrotasks();

    expect(part(document.body, '#outer-part').received).toEqual(['outer']);
    expect(part(document.body, '#inner-part').received).toEqual(['inner']);
  });

  // A part already answered stays with its provider when a nearer one appears later between them,
  // whichever path answered it: an ordinary request (the `normal` part, passes before the fix) and
  // a late one (`early`) end up the same, still receiving the outer provider's updates.
  it('a part answered by an outer provider is not rebound by a nearer provider that appears later', async () => {
    const ctx = createContext<string>(Symbol('late-inner'));
    const outerValue = signal('OUTER');
    const outer = document.createElement('div');
    const middle = document.createElement('div');
    const partTag = freshTag('part');
    customElements.define(partTag, partClass(ctx, { subscribe: true }));
    outer.append(middle);
    document.body.append(outer);
    const early = document.createElement(partTag) as RecordingPart;
    middle.append(early);

    const outerHost = new MountHost(() => {});
    new ContextProvider(outerHost, () => outer, ctx, outerValue);
    outerHost.connect();
    await flushMicrotasks();
    const normal = document.createElement(partTag) as RecordingPart;
    middle.append(normal);

    const innerHost = new MountHost(() => {});
    new ContextProvider(innerHost, () => middle, ctx, 'INNER');
    innerHost.connect();
    await flushMicrotasks();
    outerValue.set('OUTER-2');

    expect(normal.received).toEqual(['OUTER', 'OUTER-2']);
    expect(early.received).toEqual(['OUTER', 'OUTER-2']);
  });
});

describe('a request no provider has answered yet', () => {
  it('a part that disconnects before any provider arrives leaves no listener behind', async () => {
    const ctx = createContext<unknown>(Symbol('late-gone'));
    const rootTag = freshTag('root');
    const partTag = freshTag('part');
    customElements.define(partTag, partClass(ctx));
    const listeners = trackProviderListeners();
    document.body.innerHTML = `<${rootTag} id="r"><${partTag} id="gone"></${partTag}><${partTag} id="stays"></${partTag}></${rootTag}>`;
    const gone = part(document.body, '#gone');
    const stays = part(document.body, '#stays');

    gone.remove();
    stays.remove();
    expect(listeners.outstanding()).toBe(0);

    const root = document.getElementById('r') as HTMLElement;
    root.append(stays);
    customElements.define(rootTag, rootClass(ctx));
    await flushMicrotasks();
    expect(stays.received).toEqual(['r']); // the reconnected part still joins
    expect(gone.received).toEqual([]); // the departed one is never called
    expect(listeners.outstanding()).toBe(0);
  });

  it('every listener is gone once the last pending request is answered', async () => {
    const ctx = createContext<unknown>(Symbol('late-drain'));
    const rootTag = freshTag('root');
    const partTag = freshTag('part');
    customElements.define(partTag, partClass(ctx, { subscribe: true }));
    const listeners = trackProviderListeners();
    document.body.innerHTML = `<${rootTag} id="r"><${partTag} id="a"></${partTag}><${partTag} id="b"></${partTag}></${rootTag}>`;

    customElements.define(rootTag, rootClass(ctx));
    await flushMicrotasks();
    expect(part(document.body, '#a').received).toEqual(['r']);
    expect(part(document.body, '#b').received).toEqual(['r']);
    expect(listeners.outstanding()).toBe(0);
  });

  it('is answered across a shadow-root boundary, open or closed', async () => {
    const ctx = createContext<unknown>(Symbol('late-shadow'));
    const rootTag = freshTag('root');
    const partTag = freshTag('part');
    customElements.define(partTag, partClass(ctx));
    document.body.innerHTML = `<${rootTag} id="r"><div id="open-host"></div><div id="closed-host"></div></${rootTag}>`;
    const openShadow = (document.getElementById('open-host') as HTMLElement).attachShadow({
      mode: 'open',
    });
    const closedShadow = (document.getElementById('closed-host') as HTMLElement).attachShadow({
      mode: 'closed',
    });
    openShadow.innerHTML = `<div><${partTag} data-part></${partTag}></div>`;
    closedShadow.innerHTML = `<${partTag} data-part></${partTag}>`;

    customElements.define(rootTag, rootClass(ctx));
    await flushMicrotasks();
    expect(part(openShadow).received).toEqual(['r']);
    expect(part(closedShadow).received).toEqual(['r']);
  });

  it('is answered by a late provider inside the same shadow root', async () => {
    const ctx = createContext<string>(Symbol('late-in-shadow'));
    const host = document.createElement('div');
    document.body.append(host);
    const shadow = host.attachShadow({ mode: 'open' });
    const container = document.createElement('div');
    const child = document.createElement('div');
    container.append(child);
    shadow.append(container);

    const received = vi.fn();
    const consumerHost = new MountHost(() => {});
    new ContextConsumer(consumerHost, () => child, ctx, received);
    consumerHost.connect();
    const providerHost = new MountHost(() => {});
    new ContextProvider(providerHost, () => container, ctx, 'shadowed');
    providerHost.connect();
    await flushMicrotasks();
    expect(received).toHaveBeenCalledExactlyOnceWith('shadowed', undefined);
  });
});

describe('cost', () => {
  // Passes before the fix: importing the module must stay free of side effects (`sideEffects:
  // false`), so the late path may install nothing until a request goes unanswered.
  it('importing context.ts installs no listener', async () => {
    vi.resetModules();
    const add = vi.spyOn(EventTarget.prototype, 'addEventListener');
    // Dynamic on purpose: the module's evaluation is what is under test, after the spy is in place.
    await import('./context.js');
    expect(add.mock.calls.filter(([type]) => type.startsWith('context-'))).toEqual([]);
  });

  // Passes before the fix: with nothing pending, a provider's connect costs at most one event
  // dispatch, installs nothing outside its own element and schedules nothing.
  it('a provider connecting with no pending request dispatches one event at most and schedules nothing', () => {
    const ctx = createContext<string>(Symbol('idle'));
    const container = document.createElement('div');
    document.body.append(container);
    const providerHost = new MountHost(() => {});
    new ContextProvider(providerHost, () => container, ctx, 'dark');

    const add = vi.spyOn(EventTarget.prototype, 'addEventListener');
    const dispatch = vi.spyOn(EventTarget.prototype, 'dispatchEvent');
    const microtask = vi.spyOn(globalThis, 'queueMicrotask');
    providerHost.connect();

    expect(dispatch.mock.calls.length).toBeLessThanOrEqual(1);
    expect(add.mock.contexts).toEqual([container]);
    expect(microtask).not.toHaveBeenCalled();
  });
});

describe('consumers that may never get a provider', () => {
  /** Net `context-provider` listeners on `target`, and how many adds it saw in all. */
  function countOn(target: EventTarget): { added: () => number; net: () => number } {
    let net = 0;
    let added = 0;
    const originalAdd = target.addEventListener.bind(target);
    const originalRemove = target.removeEventListener.bind(target);
    // Per-listener bookkeeping so a repeated add of one function counts once, as the DOM does.
    const live = new Set<EventListenerOrEventListenerObject>();
    vi.spyOn(target, 'addEventListener').mockImplementation((type, listener, options) => {
      if (type === 'context-provider' && listener !== null && !live.has(listener)) {
        live.add(listener);
        added += 1;
        net += 1;
      }
      originalAdd(type, listener, options);
    });
    vi.spyOn(target, 'removeEventListener').mockImplementation((type, listener, options) => {
      if (type === 'context-provider' && listener !== null && live.delete(listener)) net -= 1;
      originalRemove(type, listener, options);
    });
    return { added: () => added, net: () => net };
  }

  const STANDALONE = 6;

  function connectStandalone(partTag: string, count: number): RecordingPart[] {
    document.body.innerHTML = `<${partTag} data-part></${partTag}>`.repeat(count);
    return [...document.body.querySelectorAll<RecordingPart>('[data-part]')];
  }

  it('standalone consumers share at most one document listener while they wait', () => {
    const ctx = createContext<unknown>(Symbol('standalone-cost'));
    const partTag = freshTag('part');
    customElements.define(partTag, partClass(ctx));
    const onDocument = countOn(document);

    connectStandalone(partTag, STANDALONE);

    expect(onDocument.added()).toBeLessThanOrEqual(1);
    expect(onDocument.net()).toBeLessThanOrEqual(1);
  });

  it('releases every waiting consumer, and the shared listener, on disconnect', () => {
    const ctx = createContext<unknown>(Symbol('standalone-release'));
    const partTag = freshTag('part');
    customElements.define(partTag, partClass(ctx));
    const onDocument = countOn(document);
    const parts = connectStandalone(partTag, STANDALONE);

    for (const standalone of parts.slice(0, STANDALONE - 1)) standalone.remove();
    expect(onDocument.net()).toBe(1); // one consumer still waits, so the listener stays
    parts[STANDALONE - 1]?.remove();
    expect(onDocument.net()).toBe(0);
  });

  it('answers each waiting consumer once when a provider arrives later, then stops listening', async () => {
    const ctx = createContext<unknown>(Symbol('standalone-late'));
    const partTag = freshTag('part');
    customElements.define(partTag, partClass(ctx));
    const onDocument = countOn(document);
    const wrapper = document.createElement('div');
    wrapper.innerHTML = `<${partTag} data-part></${partTag}>`.repeat(STANDALONE);
    document.body.append(wrapper);
    const outside = document.createElement(partTag) as RecordingPart;
    document.body.append(outside);
    const parts = [...wrapper.querySelectorAll<RecordingPart>('[data-part]')];

    const host = document.createElement(BARE_HOST_TAG) as BareHost;
    document.body.append(host);
    new ContextProvider(host, () => wrapper, ctx, 'late');
    await flushMicrotasks();

    for (const waiting of parts) expect(waiting.received).toEqual(['late']);
    expect(outside.received).toEqual([]); // not under the provider: still waiting
    expect(onDocument.net()).toBe(1);
    outside.remove();
    expect(onDocument.net()).toBe(0);
  });

  it('a consumer that joined stops waiting: a later announcement does not call it again', async () => {
    const ctx = createContext<unknown>(Symbol('standalone-joined'));
    const partTag = freshTag('part');
    customElements.define(partTag, partClass(ctx));
    const wrapper = document.createElement('div');
    wrapper.innerHTML = `<${partTag} data-part></${partTag}>`;
    document.body.append(wrapper);
    const joined = part(wrapper);
    const stillWaiting = document.createElement(partTag) as RecordingPart;
    document.body.append(stillWaiting);
    const host = document.createElement(BARE_HOST_TAG) as BareHost;
    document.body.append(host);
    const first = new ContextProvider(host, () => wrapper, ctx, 'one');
    await flushMicrotasks();
    expect(joined.received).toEqual(['one']);

    first.hostDisconnected();
    first.hostConnected(); // announces again
    await flushMicrotasks();

    expect(joined.received).toEqual(['one']);
    expect(stillWaiting.received).toEqual([]);
  });
});

describe('the `context-provider` announcement (community protocol, `@lit/context` ContextRoot)', () => {
  /** `@lit/context`'s `ContextRoot`, reduced to its algorithm: buffer unanswered subscribing
   * requests that reach it, and on a `context-provider` event for their context re-dispatch them
   * from the element that made them. */
  function litContextRoot(target: EventTarget): void {
    const pending = new Map<unknown, Array<{ callback: unknown; element: EventTarget }>>();
    target.addEventListener('context-request', (event) => {
      const request = event as Event & { callback: unknown; context: unknown; subscribe?: boolean };
      if (request.subscribe !== true) return;
      const list = pending.get(request.context) ?? [];
      list.push({ callback: request.callback, element: event.composedPath()[0] as EventTarget });
      pending.set(request.context, list);
    });
    target.addEventListener('context-provider', (event) => {
      const { context } = event as Event & { context: unknown };
      const list = pending.get(context);
      if (list === undefined) return;
      pending.delete(context);
      for (const { callback, element } of list) {
        const replay = new Event('context-request', { bubbles: true, composed: true });
        Object.assign(replay, { context, callback, subscribe: true });
        element.dispatchEvent(replay);
      }
    });
  }

  it('a foreign ContextRoot replays its buffered request when our provider connects', () => {
    const ctx = createContext<string>(Symbol('lit-root'));
    const container = document.createElement('div');
    const child = document.createElement('div');
    container.append(child);
    document.body.append(container);
    litContextRoot(document.body);

    const seen: string[] = [];
    const request = new Event('context-request', { bubbles: true, composed: true });
    Object.assign(request, {
      context: ctx,
      callback: (value: string) => seen.push(value),
      subscribe: true,
    });
    child.dispatchEvent(request);
    expect(seen).toEqual([]);

    const providerHost = new MountHost(() => {});
    new ContextProvider(providerHost, () => container, ctx, 'dark');
    providerHost.connect();
    expect(seen).toEqual(['dark']);
  });

  it('our pending consumer is answered by a foreign provider that announces itself', async () => {
    const ctx = createContext<string>(Symbol('foreign-provider'));
    const container = document.createElement('div');
    const child = document.createElement('div');
    container.append(child);
    document.body.append(container);

    const received = vi.fn();
    const consumerHost = new MountHost(() => {});
    new ContextConsumer(consumerHost, () => child, ctx, received);
    consumerHost.connect();

    // A provider written against the protocol: answer matching requests, then announce.
    container.addEventListener('context-request', (event) => {
      const request = event as Event & { callback: (value: string) => void; context: unknown };
      if (request.context !== ctx) return;
      event.stopPropagation();
      request.callback('foreign');
    });
    const announcement = new Event('context-provider', { bubbles: true, composed: true });
    Object.assign(announcement, { context: ctx, contextTarget: container });
    container.dispatchEvent(announcement);
    await flushMicrotasks();

    expect(received).toHaveBeenCalledExactlyOnceWith('foreign', undefined);
  });
});
