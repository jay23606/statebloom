// The one check every navigation target passes before the router hands it to the platform or stores
// it: `navigate()`/`createHref()` of all three navigators, a memory navigator's initial entries, and
// `resolveTo()`'s result. Not exported from the package index.

/**
 * A fixed, never-resolved origin for resolving a target where there is no `window` to ask: the
 * memory navigator's origin, and the base `resolveTo()` checks its result against.
 */
export const PLACEHOLDER_ORIGIN = 'http://memory.invalid';

/**
 * Resolves `to` against `base` with the URL standard, as `history.pushState()` and
 * `navigation.navigate()` do, and returns the result when its origin is `origin`.
 *
 * Throws a `TypeError` otherwise: a network-path reference (`//host/x`, and the `/\host/x` and
 * `\\host/x` forms the URL parser reads the same way), an absolute URL on another origin, or a
 * scheme such as `javascript:` or `data:`. The message names the origin the target resolves to (or
 * its scheme, for an opaque origin) and never the target itself, so credentials or tokens in it are
 * not repeated.
 */
export function resolveSameOrigin(to: string, base: string, origin: string): URL {
  const url = new URL(to, base);
  if (url.origin !== origin) {
    const destination = url.origin === 'null' ? `a ${url.protocol} URL` : url.origin;
    throw new TypeError(
      `Router navigation target resolves to ${destination}, not the current origin. The router ` +
        'navigates within the app only; leave the site with location.assign() or a plain link.'
    );
  }
  return url;
}
