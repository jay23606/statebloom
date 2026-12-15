// The matrix's host roster. One list, imported by both legs, so a host added here is covered by
// the vitest suite and the real-browser check alike, with no second place to remember.
import { createAngularAdapter } from '../hosts/angular-host.js';
import { createLitAdapter } from '../hosts/lit-host.js';
import { createPlainDomAdapter } from '../hosts/plain-dom-host.js';
import { createPreactAdapter } from '../hosts/preact-host.js';
import { createReactAdapter } from '../hosts/react-host.js';
import { createSolidAdapter } from '../hosts/solid-host.js';
import { createSvelteAdapter } from '../hosts/svelte-host.js';
import { createVueAdapter } from '../hosts/vue-host.js';
import type { HostAdapter } from './types.js';

/** Plain DOM first: it is the control, and a failure there means the fixture or
 * `defineView` is at fault rather than any framework. */
export function createAdapters(): readonly HostAdapter[] {
  return [
    createPlainDomAdapter(),
    createReactAdapter(),
    createVueAdapter(),
    createSvelteAdapter(),
    createSolidAdapter(),
    createAngularAdapter(),
    // the Lit and Preact hosts run every shared case through the same roster.
    createLitAdapter(),
    createPreactAdapter(),
  ];
}
