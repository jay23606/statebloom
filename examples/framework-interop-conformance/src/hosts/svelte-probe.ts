// The observation surface `SvelteInteropHost.svelte` writes into. Split out of the adapter
// so both the component and the adapter can import the type without either importing the other.
import type { HostInputs } from '../spec/types.js';

export interface SvelteHostController {
  forceRerender(): void;
  setCount(value: number): void;
  setInputs(patch: Partial<HostInputs>): void;
}

export interface SvelteHostProbe {
  authorChild: HTMLElement | null;
  authorChildClicks: number;
  boundCount: number;
  controller: SvelteHostController | null;
  element: HTMLElement | null;
  emissions: number[];
  renderCount: number;
}
