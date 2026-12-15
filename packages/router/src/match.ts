import type { Dispose } from '@statebloom/view';
import type { z } from 'zod';
import { joinPaths } from './location.js';

// A layout/parent mount: returns its teardown plus the outlet element its child mounts into.
export type MountLayout = (container: HTMLElement) => { dispose: Dispose; outlet: HTMLElement };

export interface RouteObject<TDepKey extends string = string> {
  children?: RouteObject<TDepKey>[];
  /**
   * The host-injected dependency keys this route declares its `mount`/`layout` reads. This
   * package stays free of any consumer's concrete store/service names by making the key type a
   * parameter: `RouteObject` defaults `TDepKey` to `string`, and a host binds it to its own closed
   * union of injectable keys — e.g. `RouteObject<'authStore' | 'navigator'>` — so the closed set of
   * valid dep keys lives with the host's route table, never here.
   *
   * The intended pattern (the host owns it): a route co-locates its own requirements as
   * `deps: ['navigator', 'workspaceStore']` on the route object, and one generic binder in the host
   * reads this field to wrap the route's `mount`/`layout` with exactly those deps as the function's
   * second argument. A route with no `deps` (or an empty array) keeps its exact original function
   * reference (no wrapper). This engine itself never reads `deps` — it is inert metadata the host's
   * binder interprets; the matcher calls `route.mount`/`route.layout` unchanged.
   */
  deps?: readonly TDepKey[];
  index?: boolean;
  layout?: MountLayout; // owned layout parent; child mounts into the returned outlet
  mount?: (container: HTMLElement) => Dispose; // owned mount; mutually exclusive with `layout`
  /**
   * Optional runtime (Zod) validation for this route's params. Validated against the
   * cumulative params object matched so far at this route's level (this route's own newly
   * captured params merged on top of every ancestor's) — not just the params this level's own
   * `path` segment introduces. This is deliberately more permissive than "only my own params":
   * params accumulate across a branch's chain (see `matchBranch`), and a route's schema may
   * legitimately want to constrain a value an ancestor route captured (e.g. a nested route that
   * only makes sense for a subset of a parent's param values), not only the param it introduces
   * itself. A schema that only cares about its own field is unaffected — Zod object schemas
   * strip unrecognized keys by default, so passing extra accumulated params a schema doesn't
   * declare does not fail validation.
   *
   * A route with no `paramsSchema` matches on its path alone. A route with one that fails
   * validation makes `matchBranch` treat the whole branch as a non-match (returns `null`), so
   * `matchRoutes`'s ranked-branch loop falls through to the next branch. That is the same mechanism
   * as a routing miss, which resolves to the route table's catch-all `*` (not-found) route, so a
   * call site that treats "no match" as "fall through / do nothing" needs no change.
   */
  paramsSchema?: z.ZodType<Record<string, string>>;
  path?: string;
}

export interface RouteMatch<TDepKey extends string = string> {
  params: Readonly<Record<string, string>>;
  pathname: string;
  pathnameBase: string;
  route: RouteObject<TDepKey>;
}

// ── Type-level param-key extraction ────────────────────────────────────────
// Generic, app-agnostic utilities: given a route table's literal `path` strings (preserved via
// `as const satisfies RouteObject[]` at the call site — see a host's route table), derive the flat
// union of every `:name` / `*` segment anywhere in the tree. Consumers use this to type-check
// param-key access instead of stringly `Record<string, string>` lookups.

/** A single path segment (`:name` or `*`) → its param key, or `never` for static segments. */
type ParamNameFromSegment<Seg extends string> = Seg extends `:${infer Name}`
  ? Name
  : Seg extends '*'
    ? '*'
    : never;

/** The union of param keys found anywhere in a single route `path` string. */
export type ParamsFromPath<Path extends string> = Path extends `${infer Head}/${infer Rest}`
  ? ParamNameFromSegment<Head> | ParamsFromPath<Rest>
  : ParamNameFromSegment<Path>;

/** The union of param keys found anywhere in a route tree (recursing through `children`). */
export type RouteParamKeys<Routes extends readonly RouteObject[]> = Routes[number] extends infer R
  ? R extends { children?: infer C; path?: infer P }
    ?
        | (P extends string ? ParamsFromPath<P> : never)
        | (C extends readonly RouteObject[] ? RouteParamKeys<C> : never)
    : never
  : never;

interface RouteMeta<TDepKey extends string = string> {
  relativePath: string;
  route: RouteObject<TDepKey>;
}

interface CompiledPath {
  paramNames: string[];
  regex: RegExp;
}

interface RouteBranch<TDepKey extends string = string> {
  /** One compiled matcher per level, built once with the branch. */
  compiled: CompiledPath[];
  routesMeta: RouteMeta<TDepKey>[];
  score: number;
}

const PARAM = 3;
const STATIC = 10;
const SPLAT = -2;
const INDEX = 2;
const EMPTY = 1;

function computeScore(path: string, index: boolean): number {
  const segments = path.split('/');
  let score = segments.length;
  if (index) score += INDEX;
  for (const seg of segments) {
    if (seg === '') score += EMPTY;
    else if (seg === '*') score += SPLAT;
    else if (seg.startsWith(':')) score += PARAM;
    else score += STATIC;
  }
  return score;
}

function flattenRoutes<TDepKey extends string>(
  routes: readonly RouteObject<TDepKey>[],
  branches: RouteBranch<TDepKey>[] = [],
  parentMeta: RouteMeta<TDepKey>[] = [],
  parentPath = ''
): RouteBranch<TDepKey>[] {
  for (const route of routes) {
    const relativePath = route.path ?? '';
    const path = joinPaths([parentPath, relativePath]);
    const meta: RouteMeta<TDepKey> = { route, relativePath };
    const routesMeta = [...parentMeta, meta];

    if (route.children && route.children.length > 0) {
      flattenRoutes(route.children, branches, routesMeta, path);
    }
    if (route.path == null && !route.index && (!route.children || route.children.length === 0)) {
      continue;
    }
    branches.push({ compiled: [], routesMeta, score: computeScore(path, route.index === true) });
  }
  return branches;
}

/**
 * Every distinct, navigable full path pattern in a route tree (e.g. `/workspaces/:workspaceSlug`),
 * preserving `:param`/`*` segments as literal tokens rather than matching them against a URL. This
 * is the single source of truth for "list every route" consumers (e.g. a route-crawl manifest
 * generator) — it reuses the exact same parent-path + `joinPaths` composition `flattenRoutes` uses
 * for matching, so the crawl list can never drift from how the router itself resolves paths.
 *
 * Wildcard catch-all segments (`path: '*'`, used for not-found routes) are excluded — they aren't
 * a real page a user navigates to. A trailing slash produced by an index/`path: ''` child that
 * resolves to the same URL as its parent (e.g. a `path: ''` dashboard child under
 * `/workspaces/:workspaceSlug`) is stripped before dedup, so such children collapse into their
 * parent's single entry instead of appearing as a spurious near-duplicate.
 */
export function listRoutePaths(routes: readonly RouteObject[]): string[] {
  const seen = new Set<string>();
  const paths: string[] = [];

  function walk(nodes: readonly RouteObject[], parentPath: string): void {
    for (const route of nodes) {
      const relativePath = route.path ?? '';
      if (relativePath !== '*') {
        const joined = joinPaths([parentPath, relativePath]);
        const full = joined.length > 1 ? joined.replace(/\/+$/, '') : joined;
        if (!seen.has(full)) {
          seen.add(full);
          paths.push(full);
        }
        if (route.children && route.children.length > 0) {
          walk(route.children, full);
        }
      }
    }
  }

  walk(routes, '');
  return paths;
}

function rankBranches<TDepKey extends string>(
  branches: RouteBranch<TDepKey>[]
): RouteBranch<TDepKey>[] {
  return branches
    .map((b, i) => ({ b, i }))
    .sort((a, z) => (z.b.score !== a.b.score ? z.b.score - a.b.score : a.i - z.i))
    .map((x) => x.b);
}

const escapeRegExp = (value: string): string =>
  value.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);

/**
 * A static segment matches either as authored or in the percent-encoded form the browser and the
 * navigators report in `pathname` (`/über` -> `/%C3%BCber`, `/a b` -> `/a%20b`). Params are
 * decoded on the way out; static segments are compared against the raw pathname text, so they need
 * both forms.
 */
function staticSegmentSource(seg: string): string {
  let encodedUri: string;
  let encodedComponent: string;
  try {
    encodedUri = encodeURI(seg);
    encodedComponent = encodeURIComponent(seg);
  } catch {
    // A lone surrogate cannot be encoded, so it can never appear in a pathname: literal only.
    return escapeRegExp(seg);
  }
  const variants = [...new Set([seg, encodedUri, encodedComponent])];
  return variants.length === 1 ? escapeRegExp(seg) : `(?:${variants.map(escapeRegExp).join('|')})`;
}

export function compilePath(path: string, end: boolean): { paramNames: string[]; regex: RegExp } {
  const paramNames: string[] = [];
  let source = '^';
  const segments = path.replace(/^\/+/, '').replace(/\/+$/, '').split('/').filter(Boolean);
  for (const seg of segments) {
    if (seg === '*') {
      paramNames.push('*');
      source += '(?:/(.*))?';
    } else if (seg.startsWith(':')) {
      paramNames.push(seg.slice(1));
      source += '/([^/]+)';
    } else {
      source += '/' + staticSegmentSource(seg);
    }
  }
  if (segments.length === 0) source += '(?:/)?';
  source += end ? '/?$' : '(?=/|$)';
  return { regex: new RegExp(source, 'i'), paramNames };
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

interface PathMatch {
  params: Record<string, string>;
  pathname: string;
  pathnameBase: string;
}

export function matchPath(path: string, end: boolean, pathname: string): PathMatch | null {
  return execCompiled(compilePath(path, end), pathname);
}

function execCompiled({ regex, paramNames }: CompiledPath, pathname: string): PathMatch | null {
  const match = regex.exec(pathname);
  if (!match) return null;

  const matchedPathname = match[0] === '' ? '/' : match[0];
  const captureGroups = match.slice(1);
  const params: Record<string, string> = {};
  let pathnameBase = matchedPathname;

  paramNames.forEach((name, i) => {
    const raw = captureGroups[i];
    if (name === '*') {
      const splat = raw ?? '';
      params['*'] = safeDecode(splat);
      // pathnameBase excludes the splat remainder
      pathnameBase = matchedPathname
        .slice(0, matchedPathname.length - (splat === '' ? 0 : splat.length + 1))
        .replace(/\/+$/, '');
      if (pathnameBase === '') pathnameBase = '/';
    } else if (raw != null) {
      params[name] = safeDecode(raw);
    }
  });

  return {
    params,
    pathname: matchedPathname === '' ? '/' : matchedPathname,
    pathnameBase: pathnameBase === '' ? '/' : pathnameBase,
  };
}

function matchBranch<TDepKey extends string>(
  branch: RouteBranch<TDepKey>,
  pathname: string
): RouteMatch<TDepKey>[] | null {
  let matchedParams: Record<string, string> = {};
  let matchedPathname = '/';
  const matches: RouteMatch<TDepKey>[] = [];

  for (let i = 0; i < branch.routesMeta.length; i++) {
    const meta = branch.routesMeta[i]!;
    const remaining =
      matchedPathname === '/' ? pathname : pathname.slice(matchedPathname.length) || '/';
    const m = execCompiled(
      branch.compiled[i]!,
      remaining.startsWith('/') ? remaining : `/${remaining}`
    );
    if (!m) return null;

    matchedParams = { ...matchedParams, ...m.params };
    // A route with no `paramsSchema` is unaffected. A route with one that rejects the
    // cumulative params so far makes this branch a non-match, same as a `matchPath` miss above;
    // `matchRoutes`'s ranked-branch loop then falls through to the next branch.
    if (meta.route.paramsSchema && !meta.route.paramsSchema.safeParse(matchedParams).success) {
      return null;
    }
    const fullPathname = joinPaths([matchedPathname, m.pathname]);
    const fullPathnameBase = joinPaths([matchedPathname, m.pathnameBase]);
    matches.push({
      route: meta.route,
      params: { ...matchedParams },
      pathname: fullPathname === '' ? '/' : fullPathname,
      pathnameBase: fullPathnameBase === '' ? '/' : fullPathnameBase,
    });
    if (m.pathnameBase !== '/') matchedPathname = fullPathnameBase;
  }
  return matches;
}

// Flatten + rank + compile once per route table. Keyed by array identity: a host keeps one
// table per router, and a table is not mutated after it is first matched against.
const branchCache = new WeakMap<readonly RouteObject<never>[], RouteBranch<never>[]>();

function branchesFor<TDepKey extends string>(
  routes: readonly RouteObject<TDepKey>[]
): RouteBranch<TDepKey>[] {
  const cached = branchCache.get(routes as readonly RouteObject<never>[]);
  if (cached) return cached as RouteBranch<TDepKey>[];
  const branches = rankBranches(flattenRoutes(routes));
  for (const branch of branches) {
    branch.compiled = branch.routesMeta.map((meta, i) =>
      compilePath(meta.relativePath, i === branch.routesMeta.length - 1)
    );
  }
  branchCache.set(routes as readonly RouteObject<never>[], branches as RouteBranch<never>[]);
  return branches;
}

export function matchRoutes<TDepKey extends string = string>(
  routes: readonly RouteObject<TDepKey>[],
  pathname: string
): RouteMatch<TDepKey>[] | null {
  const branches = branchesFor(routes);
  const normalized = pathname.startsWith('/') ? pathname : `/${pathname}`;
  for (const branch of branches) {
    const matched = matchBranch(branch, normalized);
    if (matched) return matched;
  }
  return null;
}
