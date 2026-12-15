// Active route match: the fully-merged leaf params + pathnameBase, held in an owned signal. A single
// module-level singleton: the router writes it on every resolved navigation and any number of readers
// (a typed `params` accessor, a view, a controller) read it reactively. It is a singleton rather than
// a per-instance factory because one running document has exactly one active route match, and every
// consumer must observe the same one. Framework-free: it depends only on the `@statebloom/view`
// signal primitive, nothing DOM- or app-specific.
import { signal, type Signal } from '@statebloom/view';

export interface RouteMatchState {
  params: Readonly<Record<string, string>>;
  pathnameBase: string;
}

export const currentMatch: Signal<RouteMatchState> = signal<RouteMatchState>({
  params: {},
  pathnameBase: '/',
});

function shallowEqualParams(
  a: Readonly<Record<string, string>>,
  b: Readonly<Record<string, string>>
): boolean {
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  for (const key of aKeys) {
    if (a[key] !== b[key]) return false;
  }
  return true;
}

export function setCurrentMatch(
  params: Readonly<Record<string, string>>,
  pathnameBase: string
): void {
  const current = currentMatch.peek();
  if (current.pathnameBase === pathnameBase && shallowEqualParams(current.params, params)) {
    return;
  }
  currentMatch.set({ params, pathnameBase });
}
