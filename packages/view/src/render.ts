// Auto-batches template-bound `@event=` handlers. Without this, `batch()` is opt-in discipline: an
// event handler that writes two signals flushes its dependent effects twice, with a torn
// intermediate state visible to any multi-dependency effect (for example a double render on one
// key press). Wrapping lit-html's own `render()`, the one call site every owned element renders
// through, makes batching structural, and template authors see no difference: `@click=${fn}` works
// exactly as written, but the handler runs inside `batch()`.
//
// Mechanism (checked against the `lit-html@3.3.3` source,
// node_modules/.pnpm/lit-html@3.3.3/node_modules/lit-html/development/lit-html.js):
//   - `html`/`svg` tagged templates return a plain, public-shaped `TemplateResult`
//     (`{ ['_$litType$']: type, strings, values }`, the `tag()` factory, ~L201-224). `strings[i]`
//     is the static text immediately before `values[i]`'s position in the template.
//   - lit-html's own `EventPart` (~L1306-1366) supports binding an object implementing
//     `handleEvent(event)` at any `@event=` position as an alternative to a plain function
//     (`EventPart.handleEvent`, ~L1358-1364: calls `committedValue.call(host ?? element, event)` for
//     a function, `committedValue.handleEvent(event)` otherwise). This is lit-html's own public
//     extensibility seam, not a private reach-in.
//   - So: walk the `TemplateResult` tree (recursing into nested `TemplateResult`s and arrays of them,
//     the `items.map(item => html\`...\`)` shape), find values sitting at an `@event=`-preceded
//     `strings[i]` boundary that are still plain functions, and replace them with a `{ handleEvent }`
//     object that invokes the original function inside `batch()`, before handing the result to
//     lit-html's real `render()` for the actual DOM work.
//
// The `strings[i]` tail shape below matches lit-html's parser output: `html\`<button
// @click=${fn}>\`.strings` yields `["<button @click=", ">Click</button>"]` (unquoted form); the
// quoted form (`@click="${fn}"`) yields a tail of `"<button @click=\""`. Both end in `@<name>=`
// optionally followed by the opening quote character; see EVENT_BINDING_TAIL.
import {
  render as litRender,
  type RenderOptions,
  type RenderRootNode,
  type RootPart,
} from 'lit-html';
import { batch } from './signals.js';

/**
 * The `html`/`svg` tag return shape, read structurally. lit-html exports a `TemplateResult` type but
 * no standalone runtime guard for it — this interface only names the three fields this module ever
 * reads (`_$litType$`/`strings`/`values`), never lit-html's actual Part classes or any other
 * `_$`-prefixed internal.
 */
interface TemplateResultLike {
  readonly ['_$litType$']: unknown;
  readonly strings: TemplateStringsArray;
  readonly values: readonly unknown[];
}

interface DirectiveResultLike {
  readonly ['_$litDirective$']: unknown;
  readonly values: readonly unknown[];
}

function isDirectiveResultLike(value: unknown): value is DirectiveResultLike {
  return (
    typeof value === 'object' &&
    value !== null &&
    '_$litDirective$' in value &&
    Array.isArray((value as { values?: unknown }).values)
  );
}

function isTemplateResultLike(value: unknown): value is TemplateResultLike {
  return (
    typeof value === 'object' &&
    value !== null &&
    '_$litType$' in value &&
    'strings' in value &&
    'values' in value
  );
}

/**
 * Matches the tail of a `strings[i]` segment that precedes an event-binding value: `@click=` (bare
 * form) or `@click="`/`@click='` (lit-html's quoted-attribute form; the closing quote lands in the
 * next strings segment, after the value). Matches the lit-html parser output shown in the module
 * comment above.
 */
const EVENT_BINDING_TAIL = /@[A-Za-z_$][\w$-]*=["']?$/;

type EventHandlerFn = (this: unknown, event: Event) => unknown;

interface EventListenerObjectLike {
  handleEvent(event: Event): void;
}

/**
 * Per-host, per-original-function memoization: the same handler reference across re-renders
 * produces the same wrapper object, instead of a fresh `{ handleEvent }` allocation every render.
 * lit-html's own `EventPart._$setValue` (~L1319-1356) only removes and re-adds the DOM listener when
 * a `nothing` transition occurs or when `capture`/`once`/`passive` differ between the old and new
 * committed value; both are `undefined` on a plain function and on the wrapper alike, so this
 * memoization is not what prevents `addEventListener`/`removeEventListener` churn. It keeps the
 * wrapper's identity as stable as the handler's, and avoids an allocation per render for every
 * handler that never changes.
 *
 * Keyed by host first, then by function, both `WeakMap`s. Host-first matters for inline handlers: a
 * list that renders `@click=${() => pick(item)}` per row passes a fresh arrow every render, and a
 * function-first cache allocated a new `WeakMap` plus an entry object for each one. Here a fresh
 * arrow costs one wrapper and one `set` on the host's existing inner map, and an entry whose
 * function is collected goes with it.
 *
 *   - `hostWrappers` is a `WeakMap` over the render `host` option, which is often a pooled or
 *     transient element (a list-row template, a repeatedly-opened overlay/form, a virtual-list cell),
 *     and so is not a singleton that outlives the app. A plain `Map` would retain every host that ever
 *     rendered a handler, plus the wrapper's own closure over that host, for as long as the handler
 *     function lives, i.e. forever for a stable module-level/prototype handler. In a long-session
 *     local-first app, creating and destroying such an element type N times would leak N detached
 *     hosts. A `WeakMap` lets a host (and its cached wrappers) be collected as soon as nothing else
 *     references it, independent of any handler's lifetime.
 *   - `noHostWrappers` serves a render with no `host`: there is no per-instance key to tell renders
 *     apart, so there is one wrapper per function, held only as long as the function is.
 */
const hostWrappers = new WeakMap<object, WeakMap<EventHandlerFn, EventListenerObjectLike>>();
const noHostWrappers = new WeakMap<EventHandlerFn, EventListenerObjectLike>();

/**
 * `RenderOptions.host` is `object | undefined`: absent, or a valid `WeakMap` key. The `function`
 * arm is defensive: functions are valid `WeakMap` keys too, and nothing here rules out a caller
 * passing one as `host`, even though lit-html's own type never does.
 */
function isWeakMapKeyableHost(host: unknown): host is object {
  return (typeof host === 'object' && host !== null) || typeof host === 'function';
}

function createBatchedWrapper(fn: EventHandlerFn, host: unknown): EventListenerObjectLike {
  return {
    handleEvent(event: Event): void {
      // Same `this` semantics as lit-html's own `EventPart.handleEvent` for a plain-function
      // listener (`this.options?.host ?? this.element`): prefer the render's `host` option; fall
      // back to `event.currentTarget`, which, for the duration of this synchronous dispatch, is
      // the same DOM node lit-html would have used as `this.element` (the node the listener is
      // attached to), since event dispatch has not yet advanced past it.
      batch(() => fn.call(host ?? event.currentTarget, event));
    },
  };
}

function getBatchedHandler(fn: EventHandlerFn, host: unknown): EventListenerObjectLike {
  let byFn = noHostWrappers;
  if (isWeakMapKeyableHost(host)) {
    let hostMap = hostWrappers.get(host);
    if (!hostMap) {
      hostMap = new WeakMap();
      hostWrappers.set(host, hostMap);
    }
    byFn = hostMap;
  }
  let wrapped = byFn.get(fn);
  if (!wrapped) {
    wrapped = createBatchedWrapper(fn, host);
    byFn.set(fn, wrapped);
  }
  return wrapped;
}

/**
 * Recurse into one template value: wrap it if it's itself a nested `TemplateResult`, recurse through
 * arrays (the `` items.map(item => html`...`) `` shape), or return it unchanged otherwise. Returns the
 * same reference when nothing needed wrapping, so a subtree with no event bindings allocates
 * nothing new, and it never mutates its input (lit-html's own diffing, or any other code holding a
 * reference to the original value, must keep seeing the untouched original).
 *
 * Exported for `keyedRepeat` (`template-directives.ts`) to reuse: lit-html's `repeat()` directive
 * invokes its per-item template callback lazily, inside its own `RepeatDirective.render()`/
 * `update()`, which runs during lit-html's commit, strictly after `render()` below has returned
 * from this walk. A raw re-export of `repeat` would therefore run every `@event=` handler inside a
 * repeated item's template outside `batch()`, defeating the batching guarantee for exactly the items
 * most likely to have many handlers (list rows). `keyedRepeat` runs this function over each item's
 * freshly-built `TemplateResult` before handing it to lit-html's `repeat()`; see that module's header
 * for the mechanism.
 */
export function processValue(value: unknown, host: unknown): unknown {
  if (Array.isArray(value)) {
    return mapLazily(value, host);
  }
  if (isTemplateResultLike(value)) {
    return wrapTemplateResult(value, host);
  }
  if (isDirectiveResultLike(value)) {
    // A directive result (`cache(html...)`, `guard`, `until`, ...) holds its arguments in `values`,
    // and lit-html resolves it only during the real commit, after this walk. Walk the arguments so a
    // nested template's `@event=` handlers are wrapped like any other. Only eager template arguments
    // are reachable: a template a directive builds lazily, during the commit, from a callback
    // argument (`guard`'s callback, `repeat`'s item callback) is not seen here; use `keyedRepeat`
    // for repeats. `when` and `choose` are not directives: they call their callback while the
    // template is built and return its result, which reaches this walk as a plain `TemplateResult`.
    const values = mapLazily(value.values, host);
    if (values === value.values) return value;
    return { ...value, values };
  }
  if (isIteratorLike(value)) {
    return walkIterator(value, host);
  }
  return value;
}

/** An iterator that is its own iterable: the generator lit-html's `map` and `join` return. Other
 * iterables (a `Set`, a custom collection) are not matched: they can be iterated again, so a caller may
 * rely on their identity (a `guard` dependency), which a wrapper would change on every render. */
function isIteratorLike(value: unknown): value is Iterator<unknown> & Iterable<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Partial<Iterator<unknown>>).next === 'function' &&
    typeof (value as Partial<Iterable<unknown>>)[Symbol.iterator] === 'function'
  );
}

/**
 * Wrap a one-shot iterator so each item it yields is walked as it is pulled. lit-html's `map` and `join`
 * generators run their callback during the commit, after the walk of the outer template has
 * returned, and lit-html consumes the generator once. Walking at the pull covers the templates the
 * callback builds there; nothing is pulled before the commit does.
 */
function walkIterator(items: Iterable<unknown>, host: unknown): Iterable<unknown> {
  return {
    *[Symbol.iterator]() {
      for (const item of items) yield processValue(item, host);
    },
  };
}

/** `Array.map` that allocates only from the first element that changes; otherwise returns `items`. */
function mapLazily(items: readonly unknown[], host: unknown): readonly unknown[] {
  let mapped: unknown[] | undefined;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const next = processValue(item, host);
    if (mapped === undefined) {
      if (next === item) continue;
      mapped = items.slice(0, i);
    }
    mapped.push(next);
  }
  return mapped ?? items;
}

/**
 * Build a new `TemplateResult`-shaped object with any plain-function `@event=` value replaced by its
 * batched wrapper, without mutating `result`. Values already at an `@event=` position that are not
 * plain functions (`nothing`, an existing `{ handleEvent }` object, a directive result) pass through
 * unwrapped; only `typeof value === 'function'` is ever replaced. Returns `result` itself, unchanged,
 * when no value in it needed wrapping; the mapped values array is allocated lazily, at the first
 * changed value.
 */
function wrapTemplateResult(result: TemplateResultLike, host: unknown): TemplateResultLike {
  const { strings, values } = result;
  let nextValues: unknown[] | undefined;
  for (let i = 0; i < values.length; i++) {
    const value = values[i];
    const tail = strings[i];
    let next: unknown;
    if (tail !== undefined && typeof value === 'function' && EVENT_BINDING_TAIL.test(tail)) {
      next = getBatchedHandler(value as EventHandlerFn, host);
    } else {
      next = processValue(value, host);
    }
    if (nextValues === undefined) {
      if (next === value) continue;
      nextValues = values.slice(0, i);
    }
    nextValues.push(next);
  }
  if (nextValues === undefined) return result;
  return { ['_$litType$']: result['_$litType$'], strings, values: nextValues };
}

/**
 * Drop-in replacement for lit-html's `render()`: same call signature, same DOM output for every
 * binding that isn't an `@event=` position. For an `@event=` position bound to a plain function, the
 * handler is invoked as written, wrapped in `batch()`, so two `signal.set()` calls inside one
 * `@click` handler flush their dependent effects once instead of twice.
 *
 * `batch()` defers only *effect* runs and leaves value visibility alone: a read after a write inside the same
 * handler still observes the just-written value. Handler-internal semantics are unchanged; only the
 * number of times downstream effects re-run afterward differs.
 *
 * Manual `addEventListener` calls never go through this function, so they keep synchronous,
 * un-batched semantics.
 *
 * The commit itself also runs inside `batch()`. lit commits one property part at a time, and each
 * `el.prop = x` on a `defineView` child is a signal write; outside a signals flush (an imperative
 * call, a deferred `schedule`, a `MountHost` flush) each write would flush on its own, so a commit
 * that changed k props would render the child k times and show k-1 torn prop combinations. Batched,
 * the effects those writes trigger run once, after the whole commit, against the consistent values.
 */
export function render(
  value: unknown,
  container: RenderRootNode,
  options?: RenderOptions
): RootPart {
  const wrapped = processValue(value, options?.host);
  return batch(() => litRender(wrapped, container, options));
}
