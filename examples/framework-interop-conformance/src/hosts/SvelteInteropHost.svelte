<!--
  The Svelte 5 host component.

  A real compiled `.svelte` component, not a hand-written approximation of one: Svelte has no runtime
  authoring form, so the only way to test what a Svelte adopter actually ships is to compile a
  component. `<svelte:element this={tag}>` is used rather than a literal tag because scenario 3 needs
  a tag that is still undefined at mount, so the tag has to be a value.

  All reactive state lives here rather than in `svelte-host.ts`, and the adapter drives it through
  the controller published on `probe` below, because runes are only available in
  `.svelte` (and `.svelte.ts`) modules, and keeping them here means the adapter stays an ordinary
  TypeScript file the repo's `tsc -b` project graph can typecheck like any other.

  `label`, `config` and `count` travel Svelte's own declarative binding, measured to land as DOM
  properties, by reference, on an upgraded custom element. `onCountChange` cannot: Svelte turns any
  `on*` attribute on an element into `addEventListener('CountChange')`, so it is assigned through
  `bind:this` in the effect below. See `property-channel.ts` for the measurements.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { assignHostOwnedProperties } from './property-channel.js';
  import type { HostInputs } from '../spec/types.js';
  import type { SvelteHostProbe } from './svelte-probe.js';

  interface Props {
    initial: HostInputs;
    probe: SvelteHostProbe;
    tag: string;
  }

  let { initial, probe, tag }: Props = $props();

  // `$state.raw`, not `$state`. Svelte's deep `$state` wraps nested objects in a reactive Proxy, so
  // `inputs.config` would arrive at the element as a proxy rather than the object the host passed,
  // and scenario 2 asserts reference identity. `.raw` is the correct tool anyway: the specification
  // replaces this object wholesale on every update, as the Vue host's `shallowRef` does.
  // Worth knowing as an adopter: passing a rich input through deep `$state` changes its identity.
  let inputs = $state.raw<HostInputs>(untrack(() => initial));
  let count = $state(0);
  let tick = $state(0);
  let element = $state<HTMLElement | null>(null);
  let authorChild = $state<HTMLElement | null>(null);

  // A stable identity, created once at component init: the same requirement the React host meets
  // with `useCallback` and the Vue host by defining the closure outside its render function. A fresh
  // closure per update would make every host update an element update too, which is what
  // scenario 10's bounded-update assertion catches.
  const onCountChange = (value: number): void => {
    probe.emissions.push(value);
    probe.boundCount = value;
    count = value;
  };

  untrack(() => probe).controller = {
    forceRerender: () => {
      tick += 1;
    },
    setCount: (value: number) => {
      probe.boundCount = value;
      count = value;
    },
    setInputs: (patch: Partial<HostInputs>) => {
      inputs = { ...inputs, ...patch };
    },
  };

  // Svelte is fine-grained: there is no single render function to count, so the host-render analogue
  // is this effect: it re-runs exactly when host-owned data the element depends on changes, which
  // is the quantity scenarios 4 and 10 bound.
  $effect(() => {
    void inputs;
    void count;
    void tick;
    probe.renderCount += 1;
  });

  $effect(() => {
    probe.element = element;
    if (element !== null) {
      assignHostOwnedProperties(element, tag, { config: inputs.config, count, onCountChange });
    }
  });

  $effect(() => {
    probe.authorChild = authorChild;
  });
</script>

{#if inputs.present}
  {#key inputs.instanceKey}
    <svelte:element this={tag} bind:this={element} label={inputs.label} config={inputs.config} {count}>
      <button
        type="button"
        data-testid="author-child"
        bind:this={authorChild}
        onclick={() => {
          probe.authorChildClicks += 1;
        }}
      >
        Edit
      </button>
    </svelte:element>
  {/key}
{/if}
