// Dev-only diagnostic: an `sb-resizable` whose separator has no accessible name. It is focusable, so
// a screen reader would announce a bare value.
//
// Dev-only and absent from production: `resizable.ts` reaches this module only inside a bare
// `process.env.NODE_ENV !== 'production'` branch, so a production bundle folds it away. Nothing here
// is exported from any package entry point: no public surface.
import { UNNAMED_SEPARATOR } from './diagnostic-registry.js';
import { emitDiagnostic } from './diagnostics.js';

const reported = new WeakSet<Element>();

/** Warns once per `host` when `handle` is still unnamed a microtask after it was wired, which leaves
 * a framework that writes attributes right after insertion time to do so. */
export function checkResizableName(host: Element, handle: Element): void {
  queueMicrotask(() => {
    if (reported.has(host) || !handle.isConnected) return;
    const named = ['aria-label', 'aria-labelledby', 'title'].some((attribute) =>
      handle.getAttribute(attribute)?.trim()
    );
    if (named) return;
    reported.add(host);
    emitDiagnostic({
      code: UNNAMED_SEPARATOR.code,
      message:
        `<${host.localName}> separator has no accessible name. Fix: set aria-label or ` +
        `aria-labelledby on <${host.localName}>. See: ${UNNAMED_SEPARATOR.url}.`,
      nodeName: host.localName,
      severity: 'warn',
    });
  });
}
