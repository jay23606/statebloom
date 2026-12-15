// Dev-only diagnostic: a `defineView` callback-property that a host framework intercepted as an
// event registration. Hosts turn an `on*`-named prop into `addEventListener` instead of a property
// write (React 19 and Svelte 5 subscribe to `CountChange`, Vue 3 to `count-change`, Solid to
// `countchange`), so the callback never fires and nothing warns. The dual-channel rule covers
// callback-props that declare an event; this check names the failure for every one that does not.
//
// A collision needs all three:
//   1. The definition declares a `properties` entry named `on<Uppercase>…` whose declared default is
//      `null`, `undefined` or a function: a callback-property.
//   2. A listener was attached on the element for a name a host derives from it (`CountChange`,
//      `count-change` or `countchange`) that the definition does not declare in `events`. A declared
//      event is a legitimate subscription, never a loss.
//   3. One microtask later the property still holds its declared default. The deferral lets a host
//      write the property and add the listener in the same patch, in either order.
// An unconfigured callback-property with no derived-name listener never reaches step 2 and must stay
// silent.
//
// The listener is seen by overriding `addEventListener` on the definition's own prototype, and only
// for a definition that declares a callback-property. Known blind spot: a listener registered before
// the tag is defined is invisible here.
//
// Dev-only, and verified absent from production: `define-view.ts` calls this module only inside a
// bare `process.env.NODE_ENV !== 'production'` branch, and nothing here is exported from any barrel.
// `define-view-callback-collision-check.prod-bundle.test.ts` asserts that a production bundle does
// not contain it.
//
// Per-host measurements and trade-offs: packages/view/DESIGN.md,
// `define-view-callback-collision-check.ts`.

import { CALLBACK_PROP_INTERCEPTED } from './diagnostic-registry.js';
import { emitDiagnostic } from './diagnostics.js';

/** A host derivation, and the host-specific fix the warning prints for it. */
interface Derivation {
  readonly eventName: string;
  readonly fix: string;
  readonly hosts: readonly string[];
}

/** One watched callback-property, as seen from one derived event name. */
interface WatchedCallback {
  readonly defaultValue: unknown;
  readonly derivation: Derivation;
  readonly key: string;
}

/** `on` + an uppercase letter: the callback-prop convention (authoring contract §2), and exactly
 * the names Vue's `isOn` recognises as listeners (a non-lowercase third character). */
const CALLBACK_PROPERTY_NAME = /^on[A-Z]/;

/** Vue 3's own `hyphenate`, applied to `key.slice(2)`: what `onCountChange` becomes in Vue. */
function hyphenate(name: string): string {
  return name.replaceAll(/\B([A-Z])/g, '-$1').toLowerCase();
}

/** Every measured derivation for one callback-property key. Two derivations that land on the same
 * name (`onChange` is `change` to both Vue and Solid) are merged, so one listener produces one
 * warning naming both hosts. */
function derivationsFor(key: string): readonly Derivation[] {
  const remainder = key.slice(2);
  const candidates: Derivation[] = [
    {
      eventName: remainder,
      fix:
        `React: assign it through a ref — ref={(el) => { if (el) el.${key} = fn; }}. ` +
        `Svelte: bind:this={el}, then assign el.${key} = fn in an $effect. ` +
        `Angular: assign el.${key} = fn through a #ref view query — the (${remainder}) binding ` +
        `NG0306 suggests is this same lost callback.`,
      hosts: ['React 19', 'Svelte 5'],
    },
    {
      eventName: hyphenate(remainder),
      fix: `Vue: bind it as a DOM property — .${key}="fn" in a template, '.${key}': fn in h().`,
      hosts: ['Vue 3'],
    },
    {
      eventName: remainder.toLowerCase(),
      fix: `Solid: force the property channel — prop:${key}={fn} in JSX, 'prop:${key}': () => fn with solid-js/h.`,
      hosts: ['Solid'],
    },
  ];
  const byName = new Map<string, Derivation>();
  for (const candidate of candidates) {
    const earlier = byName.get(candidate.eventName);
    byName.set(
      candidate.eventName,
      earlier === undefined
        ? candidate
        : {
            eventName: candidate.eventName,
            fix: `${earlier.fix} ${candidate.fix}`,
            hosts: [...earlier.hosts, ...candidate.hosts],
          }
    );
  }
  return [...byName.values()];
}

/** The warning text: element, property, the derived name that was listened for, and the fix. */
export function callbackCollisionMessage(
  tagName: string,
  key: string,
  derivation: Derivation
): string {
  return (
    `[StateBloom dev] <${tagName}>: a "${derivation.eventName}" event listener was attached, but ` +
    `the callback property \`${key}\` is still at its declared default — a host framework ` +
    `intercepted the \`${key}\` prop as an event registration (${derivation.hosts.join(' and ')} ` +
    `${derivation.hosts.length === 1 ? 'derives' : 'derive'} "${derivation.eventName}" from it), ` +
    `so the callback will never fire. Fix: ${derivation.fix} See: ${CALLBACK_PROP_INTERCEPTED.url}.`
  );
}

/**
 * Instruments `ctor.prototype.addEventListener` for the definition's callback-properties. A no-op
 * (nothing patched) when the definition declares none. Called once per `defineView` call, from a
 * development-only branch in `define-view.ts`.
 *
 * Each (property, derived name) pair warns at most once per definition, so a list of a hundred
 * mis-wired rows prints one warning, not a hundred.
 */
export function installCallbackCollisionCheck(
  ctor: CustomElementConstructor,
  propertyEntries: readonly (readonly [string, unknown])[],
  declaredEvents: ReadonlyMap<string, unknown>
): void {
  const watchedByEvent = new Map<string, WatchedCallback[]>();
  for (const [key, defaultValue] of propertyEntries) {
    const callbackDefault =
      defaultValue === null || defaultValue === undefined || typeof defaultValue === 'function';
    if (!CALLBACK_PROPERTY_NAME.test(key) || !callbackDefault) continue;
    for (const derivation of derivationsFor(key)) {
      if (declaredEvents.has(derivation.eventName)) continue;
      const watched = watchedByEvent.get(derivation.eventName) ?? [];
      watched.push({ defaultValue, derivation, key });
      watchedByEvent.set(derivation.eventName, watched);
    }
  }
  if (watchedByEvent.size === 0) return;

  const prototype = ctor.prototype as HTMLElement;
  const inherited = prototype.addEventListener;
  const warned = new Set<string>();

  Object.defineProperty(prototype, 'addEventListener', {
    configurable: true,
    enumerable: false,
    writable: true,
    value: function addEventListener(
      this: HTMLElement,
      type: string,
      listener: EventListenerOrEventListenerObject,
      options?: AddEventListenerOptions | boolean
    ): void {
      inherited.call(this, type, listener, options);
      const watched = watchedByEvent.get(type);
      if (watched === undefined) return;
      queueMicrotask(() => {
        for (const { defaultValue, derivation, key } of watched) {
          const id = `${key}\u0000${derivation.eventName}`;
          if (warned.has(id) || Reflect.get(this, key) !== defaultValue) continue;
          warned.add(id);
          emitDiagnostic({
            code: CALLBACK_PROP_INTERCEPTED.code,
            message: callbackCollisionMessage(this.localName, key, derivation),
            nodeName: this.localName,
            severity: 'warn',
          });
        }
      });
    },
  });
}
