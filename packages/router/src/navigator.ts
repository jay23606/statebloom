import { createPath, parsePath, type Location } from './location.js';
import { shouldInterceptNavigateEvent } from './intercept.js';
import { PLACEHOLDER_ORIGIN, resolveSameOrigin } from './sameOrigin.js';
import { focusTransiently } from './transientFocus.js';

/** Options of {@link RouterNavigator.navigate}. */
export interface NavigateOptions {
  /** Replace the current history entry instead of adding one. */
  readonly replace?: boolean;
  /**
   * What the navigation does to the viewport. `'auto'` (the default) goes to the target's fragment,
   * or to the top of the document. `'preserve'` leaves the scroll position alone, also for a target
   * with a fragment: use it when the view stays and only its URL changes, as for a filter or a sort
   * order. The memory navigator has no viewport and ignores it.
   */
  readonly scroll?: 'auto' | 'preserve';
  /**
   * Stored as a structured clone, as `history.pushState()` stores it, so changing the passed object
   * afterwards does not change the entry. The memory and History API navigators throw a
   * `DataCloneError`, before the navigation, for a value that cannot be cloned.
   */
  readonly state?: unknown;
}

/**
 * The surface the router reads and writes: the current location, `navigate`, `go`, `createHref`,
 * `subscribe` and `dispose`. {@link createMemoryNavigator}, {@link createHistoryNavigator} and
 * {@link createNavigationApiNavigator} each implement it, so a host picks the one that fits its
 * environment and the rest of its router code does not change.
 */
export interface RouterNavigator {
  /**
   * The href for `to`. Throws a `TypeError`, as {@link RouterNavigator.navigate} does, when `to`
   * resolves to another origin.
   */
  createHref(to: string): string;
  /**
   * Detach the navigator: remove every listener it added to `window` or the `Navigation` object, so
   * creating several navigators on one window does not accumulate them. A disposed navigator's
   * `getLocation()` does not follow traversals and its subscribers are not notified of them.
   * Idempotent. A no-op for the memory navigator, which adds none.
   */
  dispose(): void;
  getLocation(): Location;
  go(delta: number): void;
  /**
   * Navigate to `to`, resolved against the current entry by the URL standard: a path, a relative
   * path, a query-only or fragment-only target, or an absolute URL on the current origin.
   *
   * Throws a `TypeError`, before any history entry changes, when `to` resolves to another origin: a
   * network-path reference such as `//host/x` or `/\host/x`, an absolute URL on another origin, or a
   * scheme such as `javascript:` or `data:`. The router navigates within the app only; leave the
   * site with `location.assign()` or a plain link.
   */
  navigate(to: string, opts?: NavigateOptions): void;
  /**
   * Call `listener` after every navigation and traversal; returns the unsubscribe function.
   *
   * A listener that mounts its view later (a lazy route, a view that waits for data) returns a
   * promise that settles once the view is in the document. The History and Navigation API navigators
   * wait for the promises of all listeners before they restore the scroll position of a traversal or
   * scroll to a fragment, unless another navigation has started by then. A rejected promise ends the
   * wait too, and is still reported as an unhandled rejection. Any other return value is ignored.
   */
  subscribe(listener: () => unknown): () => void;
}

// ── Scroll restoration across the three navigators ─────────────────────────────────────────────────
// The three implementations differ on purpose:
//
//   • createNavigationApiNavigator — the platform owns it. `e.intercept()` keeps the default
//     `"after-transition"` scroll behavior: a push/replace navigation scrolls to the fragment or the
//     top, and a traversal restores the saved position. The intercept handler waits for the
//     promises subscribers returned, so "after" includes a view that mounts late. The exception is a
//     traversal to an entry whose position the navigator recorded (`createPositionRecord`), which it
//     restores itself with `scroll: 'manual'`: taking the outgoing view out of a scrolled page
//     clamps the viewport, and Chromium then saves the clamped position over the destination
//     entry's. An entry left before the navigator existed, as before a reload, has no record.
//   • createHistoryNavigator — `pushState`/`replaceState` do not touch scroll at all, and they do
//     not run the platform's fragment navigation algorithm either: the URL changes and the
//     viewport stays where the outgoing view left it. `scrollToDocumentStart()` and
//     `scrollToFragment()` below close both gaps, matching what the Navigation API path
//     gets from the platform. A target URL without a fragment scrolls to the document start
//     synchronously; a target URL with one scrolls to its target element in a microtask after the
//     subscribers ran (the host mounts the destination view synchronously inside `emit()`, the same
//     timing `createAppRouter` uses for the route transition), so the lookup sees the destination
//     view.
//     A traversal whose view mounts synchronously is left to the browser's own
//     `history.scrollRestoration` (default `'auto'`), which restores the saved position after
//     `popstate`. The browser tries once and does not expose the position, so for a view that mounts
//     late the navigator restores its own record (`createPositionRecord`) here too.
//   • createMemoryNavigator — has no DOM and no viewport (it is the in-memory/test implementation),
//     so scroll position is not a concept it can have. It must never touch `window`.
//
// `navigate(to, { scroll: 'preserve' })` turns the push/replace scroll off in both DOM navigators.
//
// Pinned by `navigator.scroll.test.ts` and, in a real page, `navigator.browser.test.ts`.
function scrollToDocumentStart(): void {
  if (typeof window === 'undefined' || typeof window.scrollTo !== 'function') return;
  window.scrollTo({ behavior: 'instant', left: 0, top: 0 });
}

/**
 * The element a fragment indicates, in the platform's order (HTML "find a potential indicated
 * element"): an element whose id equals the fragment as written in the URL, then an `<a name>`
 * anchor with that name, then the same two lookups with the fragment percent-decoded. A malformed
 * escape leaves only the raw candidate.
 */
function findFragmentTarget(fragment: string): Element | null {
  const candidates = [fragment];
  try {
    const decoded = decodeURIComponent(fragment);
    if (decoded !== fragment) candidates.push(decoded);
  } catch {
    // malformed percent-escape: the platform leaves it undecoded too
  }
  for (const candidate of candidates) {
    const byId = document.getElementById(candidate);
    if (byId !== null) return byId;
    const named = Array.from(document.querySelectorAll('a[name]')).find(
      (a) => a.getAttribute('name') === candidate
    );
    if (named !== undefined) return named;
  }
  return null;
}

/**
 * The scroll half of the platform's fragment navigation for a URL that carries a fragment. An
 * indicated element is scrolled into view; the empty fragment and `top` (ASCII case-insensitive)
 * mean the document start. Any other fragment with no element is a no-op for a same-document
 * navigation, exactly as natively, but a different path is a new view, so it starts at the top.
 */
function scrollToFragment(fragment: string, sameDocument: boolean): void {
  if (typeof document === 'undefined') return;
  const target = fragment === '' ? null : findFragmentTarget(fragment);
  if (target !== null) {
    target.scrollIntoView();
    // Natively, a fragment navigation also moves the sequential-focus starting point to the target;
    // `pushState` does not, so the next Tab would continue from the activated link. Focus without
    // scrolling again.
    if ('focus' in target) focusTransiently(target as HTMLElement);
  } else if (fragment === '' || fragment.toLowerCase() === 'top' || !sameDocument) {
    scrollToDocumentStart();
  }
}

interface ScrollPosition {
  readonly left: number;
  readonly top: number;
}

/** Where each history entry was scrolled to when it was last left, for the lifetime of a navigator. */
function createPositionRecord(): {
  /** Record where entry `key` is scrolled to. Call it before the entry stops being current. */
  leave(key: string | null): void;
  /** Where entry `key` was left; `undefined` when that is unknown, or when the host has turned
   * restoration off with `history.scrollRestoration = 'manual'`. */
  recall(key: string | null): ScrollPosition | undefined;
  /** Scroll to `position` once `mounted` resolves, unless `isCurrent()` is false by then. */
  restore(position: ScrollPosition, mounted: Mounted, isCurrent: () => boolean): Promise<void>;
} {
  const positions = new Map<string, ScrollPosition>();
  // While a restore waits for its view the viewport does not show the entry's position, so leaving
  // the entry then must not overwrite the record.
  let pending = false;
  return {
    leave(key) {
      if (key !== null && !pending)
        positions.set(key, { left: window.scrollX, top: window.scrollY });
      pending = false;
    },
    recall: (key) =>
      key === null || window.history.scrollRestoration === 'manual'
        ? undefined
        : positions.get(key),
    async restore(position, mounted, isCurrent) {
      pending = true;
      await mounted;
      if (!isCurrent()) return;
      pending = false;
      window.scrollTo({ behavior: 'instant', ...position });
    },
  };
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return typeof (value as PromiseLike<unknown> | null | undefined)?.then === 'function';
}

/** Resolves once `view` settles. A rejection ends the wait and stays an unhandled rejection, as it
 * would be if nobody waited: the promise `finally` returns rejects with it. */
function settled(view: PromiseLike<unknown>): Promise<void> {
  return new Promise((resolve) => void Promise.resolve(view).finally(resolve));
}

/** Resolves when every view of a navigation is mounted; `null` when none of them is late. */
type Mounted = Promise<unknown> | null;

/**
 * Listener set with a fan-out that survives a throwing subscriber: every listener is
 * notified, then the failure surfaces to the caller (the single error, or an `AggregateError`).
 * Iterating the live `Set` keeps unsubscribe-during-emit working. `onNotified` runs before a failure
 * surfaces, with the wait for the promises listeners returned.
 */
function createEmitter(): {
  emit(onNotified?: (mounted: Mounted) => void): void;
  subscribe(listener: () => unknown): () => void;
} {
  const listeners = new Set<() => unknown>();
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    emit(onNotified) {
      const errors: unknown[] = [];
      const late: PromiseLike<unknown>[] = [];
      for (const l of listeners) {
        try {
          const result = l();
          if (isThenable(result)) late.push(result);
        } catch (error) {
          errors.push(error);
        }
      }
      onNotified?.(late.length === 0 ? null : Promise.all(late.map(settled)));
      if (errors.length === 1) throw errors[0];
      if (errors.length > 1)
        throw new AggregateError(errors, 'Multiple navigator subscribers threw');
    },
  };
}

let keySeq = 0;
function nextKey(): string {
  keySeq += 1;
  return `${Date.now().toString(36)}${keySeq.toString(36)}`;
}

/**
 * Resolve `to` against `from` (the current entry; the root for an initial entry) with the URL
 * standard's relative-reference resolution, the same one the browser applies for the History and
 * Navigation API navigators: a query-only or fragment-only target inherits the rest of the current
 * URL, `.`/`..` segments are normalized, and a relative path replaces the base's last segment.
 * The memory navigator has no `window` to ask for an origin, so it uses the fixed placeholder one;
 * a target on another origin throws, as it does in the other two navigators.
 */
function resolveInMemory(to: string, from?: Location): URL {
  const base = from
    ? `${PLACEHOLDER_ORIGIN}${from.pathname}${from.search}`
    : `${PLACEHOLDER_ORIGIN}/`;
  return resolveSameOrigin(to, base, PLACEHOLDER_ORIGIN);
}

function toLocation(to: string, state: unknown, from?: Location): Location {
  const { pathname, search, hash } = resolveInMemory(to, from);
  return { pathname, search, hash, state, key: nextKey() };
}

/**
 * No DOM, no viewport, no scroll — see the scroll-restoration note above. Its origin is
 * `http://memory.invalid`: an absolute URL on it is accepted, and any other origin throws, from
 * `navigate()`, `createHref()` and an initial entry alike.
 */
export function createMemoryNavigator(
  initialEntries: string[] = ['/'],
  initialIndex?: number
): RouterNavigator & { _entries(): Location[]; _index(): number } {
  const entries: Location[] = initialEntries.map((e) => toLocation(e, null));
  let index = initialIndex ?? entries.length - 1;
  const { subscribe, emit } = createEmitter();

  return {
    getLocation: () => entries[index]!,
    subscribe,
    navigate(to, opts) {
      // The History API stores a structured clone, and throws for a value that has none.
      const next = toLocation(to, structuredClone(opts?.state ?? null), entries[index]);
      if (opts?.replace) {
        entries[index] = next;
      } else {
        entries.splice(index + 1, entries.length, next);
        index = entries.length - 1;
      }
      emit();
    },
    go(delta) {
      const target = Math.min(Math.max(index + delta, 0), entries.length - 1);
      if (target !== index) {
        index = target;
        emit();
      }
    },
    createHref(to) {
      resolveInMemory(to, entries[index]);
      return createPath(parsePath(to));
    },
    dispose: () => {},
    _entries: () => entries,
    _index: () => index,
  };
}

/** Throws unless `to` resolves, against the document's base URL as the platform resolves it, to the
 * window's own origin. */
function assertWindowSameOrigin(to: string): void {
  resolveSameOrigin(to, document.baseURI, window.location.origin);
}

function readWindowLocation(state: unknown): Location {
  return {
    pathname: window.location.pathname,
    search: window.location.search,
    hash: window.location.hash,
    state,
    key: nextKey(),
  };
}

/**
 * What the History navigator stores as `history.state`: the caller's state plus a key naming the
 * entry, since the History API gives a `popstate` listener no other way to tell which entry it
 * arrived at. `getLocation().state` is the caller's state alone.
 */
interface HistoryEntryState {
  readonly state: unknown;
  readonly statebloomEntry: string;
}

/** The current entry's key and state. An entry the navigator did not write (the first one, or one a
 * fragment link added) has no key, and its `history.state` is the state. */
function readHistoryEntry(): { key: string | null; state: unknown } {
  const raw: unknown = window.history.state ?? null;
  const key = (raw as Partial<HistoryEntryState> | null)?.statebloomEntry;
  return typeof key === 'string'
    ? { key, state: (raw as HistoryEntryState).state }
    : { key: null, state: raw };
}

/**
 * Create a {@link RouterNavigator} over the History API: `pushState` and `replaceState` for
 * navigation and `popstate` for traversals. After a push or replace it scrolls to the document
 * start, or to the fragment's target element once subscribers have mounted the new view. A
 * traversal keeps the browser's own scroll restoration, except to a view a subscriber mounts later:
 * the navigator then restores the position itself. `navigate()` and `createHref()` throw a
 * `TypeError` for a target on another origin. `dispose()` removes its `popstate` listener.
 *
 * `history.state` holds an envelope around the `state` passed to `navigate()`; read the state from
 * `getLocation().state`.
 */
export function createHistoryNavigator(): RouterNavigator {
  const { subscribe, emit } = createEmitter();
  let { key: entryKey, state: entryState } = readHistoryEntry();
  let current = readWindowLocation(entryState);
  // Bumped by every navigation and traversal; a queued fragment scroll runs only if no later
  // one superseded it (a subscriber redirecting during `emit()` must not scroll the old fragment).
  let navigationSeq = 0;
  const positions = createPositionRecord();

  const onPopState = (): void => {
    // The browser fires `popstate` before it restores the scroll position, so the viewport still
    // shows the entry being left.
    positions.leave(entryKey);
    ({ key: entryKey, state: entryState } = readHistoryEntry());
    current = readWindowLocation(entryState);
    const seq = (navigationSeq += 1);
    const position = positions.recall(entryKey);
    const isCurrent = (): boolean => seq === navigationSeq;
    emit((mounted) => {
      // A view that is mounted already is left to `history.scrollRestoration`.
      if (mounted !== null && position !== undefined && isCurrent())
        void positions.restore(position, mounted, isCurrent);
    });
  };
  window.addEventListener('popstate', onPopState);

  return {
    getLocation: () => current,
    subscribe,
    navigate(to, opts) {
      assertWindowSameOrigin(to);
      const { pathname: fromPathname, search: fromSearch } = window.location;
      const entry = (key: string, state: unknown): HistoryEntryState => ({
        statebloomEntry: key,
        state,
      });
      if (opts?.replace) {
        window.history.replaceState(entry(entryKey ?? nextKey(), opts.state ?? null), '', to);
        positions.leave(entryKey);
      } else {
        // Cloned first: a state that cannot be cloned must throw before the current entry changes.
        const next = entry(nextKey(), structuredClone(opts?.state ?? null));
        if (entryKey === null) {
          entryKey = nextKey();
          window.history.replaceState(entry(entryKey, entryState), '');
        }
        positions.leave(entryKey);
        window.history.pushState(next, '', to);
      }
      // Read the platform's clone back: the caller's object is not the entry's state.
      ({ key: entryKey, state: entryState } = readHistoryEntry());
      current = readWindowLocation(entryState);
      const seq = (navigationSeq += 1);
      if (opts?.scroll === 'preserve') {
        emit();
        return;
      }
      const fragment = window.location.hash.slice(1);
      if (fragment === '') {
        // Match the Navigation API path's push/replace default.
        scrollToDocumentStart();
        emit();
        return;
      }
      // `pushState`/`replaceState` never run the fragment navigation algorithm, so do its
      // scroll here, after `emit()` has let subscribers mount the destination view.
      const sameDocument =
        window.location.pathname === fromPathname && window.location.search === fromSearch;
      let late: Mounted = null;
      const scroll = (): void => {
        if (seq === navigationSeq) scrollToFragment(fragment, sameDocument);
      };
      queueMicrotask(() => {
        if (late === null) scroll();
        else void late.then(scroll);
      });
      emit((mounted) => {
        late = mounted;
      });
    },
    go(delta) {
      window.history.go(delta);
    },
    createHref(to) {
      assertWindowSameOrigin(to);
      return to;
    },
    dispose() {
      window.removeEventListener('popstate', onPopState);
    },
  };
}

function urlToLocation(url: string, state: unknown): Location {
  const u = new URL(url, window.location.origin);
  return { pathname: u.pathname, search: u.search, hash: u.hash, state, key: nextKey() };
}

/** `navigation.navigate()`'s `info` for a navigation that keeps the scroll position: the `navigate`
 * listener reads it back from the event. */
const PRESERVE_SCROLL = Symbol('statebloom.router.preserve-scroll');

/** Options of {@link createNavigationApiNavigator}. */
export interface NavigationApiNavigatorOptions {
  /**
   * A same-origin destination the app does not render: a server route such as an OIDC `start`
   * that answers with a redirect. Its navigation is left to the browser as a document load instead
   * of being intercepted into a same-document one, which would never reach the server.
   */
  readonly isDocumentNavigation?: (url: URL) => boolean;
}

/**
 * Create a {@link RouterNavigator} over the Navigation API (`window.navigation` by default). It
 * intercepts same-origin navigations, so they stay in the document. The browser scrolls after a push
 * or replace; a traversal goes back to the entry's scroll position. The navigation finishes once the
 * promises subscribers returned have settled. A reload, and a destination for which
 * `options.isDocumentNavigation` returns `true`, load as a document. `dispose()` removes its
 * `currententrychange` and `navigate` listeners.
 */
export function createNavigationApiNavigator(
  nav: Navigation = window.navigation,
  options: NavigationApiNavigatorOptions = {}
): RouterNavigator {
  const { subscribe, emit } = createEmitter();

  const readCurrent = (): Location => {
    const entry = nav.currentEntry;
    const url = entry?.url ?? window.location.href;
    return urlToLocation(url, entry?.getState?.() ?? null);
  };
  let current = readCurrent();

  // Passes the subscribers' wait to the handler of the navigation that is committing.
  let onCommit: ((mounted: Mounted) => void) | undefined;
  const positions = createPositionRecord();

  const onCurrentEntryChange = (): void => {
    current = readCurrent();
    const committed = onCommit;
    onCommit = undefined;
    emit(committed);
  };
  nav.addEventListener('currententrychange', onCurrentEntryChange);

  // Keep same-document navigations SPA without disabling default scroll restoration.
  const onNavigate = (event: Event): void => {
    const e = event as NavigateEvent;
    positions.leave(nav.currentEntry?.key ?? null);
    // A reload asks for a new document. `location.reload()` fires `navigate` with
    // `navigationType: 'reload'` and `canIntercept: true`; intercepting it would turn the reload into
    // a same-document navigation that loads nothing, leaving the tab on its old document.
    if (e.navigationType === 'reload') return;
    const destUrl = new URL(e.destination.url);
    if (options.isDocumentNavigation?.(destUrl)) return;
    const preserveScroll = e.info === PRESERVE_SCROLL;
    const intercept = shouldInterceptNavigateEvent({
      canIntercept: e.canIntercept,
      // The platform scrolls a fragment navigation it handles itself, so preserving means taking it.
      hashChange: e.hashChange && !preserveScroll,
      destinationSameDocument: e.destination.sameDocument,
      downloadRequest: e.downloadRequest,
      formData: e.formData,
      destinationSameOrigin: destUrl.origin === window.location.origin,
    });
    if (intercept) {
      const position =
        e.navigationType === 'traverse' ? positions.recall(e.destination.key) : undefined;
      // Subscribers run on `currententrychange`, which may come before or after the handler starts.
      const committed = new Promise<{ mounted: Mounted }>((resolve) => {
        onCommit = (mounted) => resolve({ mounted });
      });
      const handler = async (): Promise<void> => {
        const { mounted } = await committed;
        if (position !== undefined) {
          await positions.restore(position, mounted, () => !e.signal.aborted);
          return;
        }
        if (mounted === null || e.signal.aborted) return;
        // A push or replace to the top has nothing to wait for; a fragment target does.
        if (!preserveScroll && e.navigationType !== 'traverse' && destUrl.hash === '') e.scroll();
        await mounted;
      };
      // Without a `scroll` option the platform default, "after-transition", applies.
      const manual = preserveScroll || position !== undefined;
      e.intercept(manual ? { handler, scroll: 'manual' } : { handler });
    }
  };
  nav.addEventListener('navigate', onNavigate);

  return {
    getLocation: () => current,
    subscribe,
    navigate(to, opts) {
      assertWindowSameOrigin(to);
      nav.navigate(to, {
        history: opts?.replace ? 'replace' : 'push',
        state: opts?.state ?? null,
        ...(opts?.scroll === 'preserve' && { info: PRESERVE_SCROLL }),
      });
    },
    go(delta) {
      if (delta === 0) return;
      window.history.go(delta);
    },
    createHref(to) {
      assertWindowSameOrigin(to);
      return to;
    },
    dispose() {
      nav.removeEventListener('currententrychange', onCurrentEntryChange);
      nav.removeEventListener('navigate', onNavigate);
      // A traversal that has not committed yet would otherwise wait for a notification forever.
      onCommit?.(null);
    },
  };
}
