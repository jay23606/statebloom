/** Whether a link click is handled as an in-app navigation: an unprevented primary-button click with
 * no modifier key, on a same-origin link that is not a download and targets `_self` or nothing. */
export function shouldHandleLinkClick(
  e: {
    altKey: boolean;
    button: number;
    ctrlKey: boolean;
    defaultPrevented: boolean;
    metaKey: boolean;
    shiftKey: boolean;
  },
  opts: { download?: boolean; sameOrigin: boolean; target?: string }
): boolean {
  if (e.defaultPrevented) return false;
  if (e.button !== 0) return false;
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
  if (opts.download) return false;
  if (opts.target && opts.target !== '' && opts.target !== '_self') return false;
  if (!opts.sameOrigin) return false;
  return true;
}

/**
 * Whether a `navigate` event is handled as an in-app (SPA) transition by `event.intercept()`.
 *
 * A fragment navigation (`/p` -> `/p#x`) is left to the platform: it scrolls to the target and
 * loads nothing. The HTML standard reports `hashChange` only for a same-document navigation that
 * differs in the fragment alone. WebKit omits the same-document condition
 * (`Navigation::innerDispatchNavigateEvent`, Source/WebCore/page/Navigation.cpp line 1468 at WebKit
 * f30433b25ddf), so `/p#x` -> `/p` reads `hashChange: true` there although a URL without a fragment
 * is never a fragment navigation: it is a document load. Declining on `hashChange` alone would let
 * that load run and cancel the requests in flight (such as a sign-in link's redemption). A fragment
 * navigation therefore needs both flags.
 */
export function shouldInterceptNavigateEvent(e: {
  canIntercept: boolean;
  destinationSameDocument: boolean;
  destinationSameOrigin: boolean;
  downloadRequest: string | null;
  formData: unknown | null;
  hashChange: boolean;
}): boolean {
  if (!e.canIntercept) return false;
  if (e.hashChange && e.destinationSameDocument) return false;
  if (e.downloadRequest !== null) return false;
  if (e.formData !== null) return false;
  if (!e.destinationSameOrigin) return false;
  return true;
}
