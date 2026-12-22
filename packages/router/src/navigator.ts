import { createPath, parsePath, type Location } from './location.js';
import { shouldInterceptNavigateEvent } from './intercept.js';
import { PLACEHOLDER_ORIGIN, resolveSameOrigin } from './sameOrigin.js';
import { focusTransiently } from './transientFocus.js';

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
   *
   * `state` is stored as a structured clone, as `history.pushState()` stores it, so changing the
   * passed object afterwards does not change the entry. The memory and History API navigators throw
   * a `DataCloneError`, before any history entry changes, for a value that cannot be cloned.
   */
  navigate(to: string, opts?: { replace?: boolean; state?: unknown }): void;
  subscribe(listener: () => void): () => void;
}

// ── Scroll restoration across the three navigators ─────────────────────────────────────────────────
// The three implementations differ on purpose:
//
//   • createNavigationApiNavigator — the platform owns it. `e.intercept()` is called with no
//     `scroll` option, so the default `"after-transition"` behavior applies: a push/replace
//     navigation scrolls to the fragment or the top, and a traversal restores the saved position.
//     Nothing to add, and nothing may be added — see the comment at the `navigate` listener.
//   • createHistoryNavigator — `pushState`/`replaceState` do not touch scroll at all, and they do
//     not run the platform's fragment navigation algorithm either: the URL changes and the
//     viewport stays where the outgoing view left it. `scrollToDocumentStart()` and
//     `scrollToFragment()` below close both gaps, matching what the Navigation API path
//     gets from the platform. A target URL without a fragment scrolls to the document start
//     synchronously; a target URL with one scrolls to its target element in a microtask after the
//     subscribers ran (the host mounts the destination view synchronously inside `emit()`, the same
//     timing `createAppRouter` uses for the route transition), so the lookup sees the destination
//     view.
//     Traversals are left alone on purpose: the browser's own `history.scrollRestoration` (default
//     `'auto'`) restores the saved position on `popstate`, and scrolling by hand would destroy
//     exactly the behavior the Navigation API path preserves.
//   • createMemoryNavigator — has no DOM and no viewport (it is the in-memory/test implementation),
//     so scroll position is not a concept it can have. It must never touch `window`.
//
// Pinned by `navigator.scroll.test.ts`.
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

/**
 * Listener set with a fan-out that survives a throwing subscriber: every listener is
 * notified, then the failure surfaces to the caller (the single error, or an `AggregateError`).
 * Iterating the live `Set` keeps unsubscribe-during-emit working.
 */
function createEmitter(): { emit(): void; subscribe(listener: () => void): () => void } {
  const listeners = new Set<() => void>();
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    emit() {
      const errors: unknown[] = [];
      for (const l of listeners) {
        try {
          l();
        } catch (error) {
          errors.push(error);
        }
      }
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
 * Create a {@link RouterNavigator} over the History API: `pushState` and `replaceState` for
 * navigation and `popstate` for traversals. After a push or replace it scrolls to the document
 * start, or to the fragment's target element once subscribers have mounted the new view; a
 * traversal keeps the browser's own scroll restoration. `navigate()` and `createHref()` throw a
 * `TypeError` for a target on another origin. `dispose()` removes its `popstate` listener.
 */
export function createHistoryNavigator(): RouterNavigator {
  const { subscribe, emit } = createEmitter();
  let current = readWindowLocation(window.history.state ?? null);
  // Bumped by every navigation and traversal; a queued fragment scroll runs only if no later
  // one superseded it (a subscriber redirecting during `emit()` must not scroll the old fragment).
  let navigationSeq = 0;

  // No scroll handling here on purpose: `history.scrollRestoration` (default `'auto'`) already
  // restores the saved position for a traversal, exactly as the Navigation API path's
  // `"after-transition"` default does.
  const onPopState = (): void => {
    current = readWindowLocation(window.history.state ?? null);
    navigationSeq += 1;
    emit();
  };
  window.addEventListener('popstate', onPopState);

  return {
    getLocation: () => current,
    subscribe,
    navigate(to, opts) {
      assertWindowSameOrigin(to);
      const method = opts?.replace ? 'replaceState' : 'pushState';
      const { pathname: fromPathname, search: fromSearch } = window.location;
      window.history[method](opts?.state ?? null, '', to);
      // Read the platform's clone back: the caller's object is not the entry's state.
      current = readWindowLocation(window.history.state);
      const seq = (navigationSeq += 1);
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
      queueMicrotask(() => {
        if (seq === navigationSeq) scrollToFragment(fragment, sameDocument);
      });
      emit();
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
 * intercepts same-origin navigations, so they stay in the document, and leaves scroll position and
 * traversal restoration to the browser. A reload, and a destination for which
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

  const onCurrentEntryChange = (): void => {
    current = readCurrent();
    emit();
  };
  nav.addEventListener('currententrychange', onCurrentEntryChange);

  // Keep same-document navigations SPA without disabling default scroll restoration.
  const onNavigate = (event: Event): void => {
    const e = event as NavigateEvent;
    // A reload asks for a new document. `location.reload()` fires `navigate` with
    // `navigationType: 'reload'` and `canIntercept: true`; intercepting it would turn the reload into
    // a same-document navigation that loads nothing, leaving the tab on its old document.
    if (e.navigationType === 'reload') return;
    const destUrl = new URL(e.destination.url);
    if (options.isDocumentNavigation?.(destUrl)) return;
    const intercept = shouldInterceptNavigateEvent({
      canIntercept: e.canIntercept,
      hashChange: e.hashChange,
      destinationSameDocument: e.destination.sameDocument,
      downloadRequest: e.downloadRequest,
      formData: e.formData,
      destinationSameOrigin: destUrl.origin === window.location.origin,
    });
    if (intercept) {
      e.intercept(); // no custom scroll -> platform default "after-transition"
    }
  };
  nav.addEventListener('navigate', onNavigate);

  return {
    getLocation: () => current,
    subscribe,
    navigate(to, opts) {
      assertWindowSameOrigin(to);
      nav.navigate(to, { history: opts?.replace ? 'replace' : 'push', state: opts?.state ?? null });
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
    },
  };
}
