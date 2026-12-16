import { segmentedControlClass, segmentedItemClass } from '@statebloom/ui/segmented-control';
import { defineToggleGroup, type ToggleGroupChangeDetail } from '@statebloom/view';
import { html, signal } from '@statebloom/view/view';
import { readout } from '../readout.js';
import type { GallerySection } from '../section.js';

export const section: GallerySection = {
  id: 'segmented-control',
  title: 'Segmented control',
  group: 'Selection',
  module: '@statebloom/ui/segmented-control',
  summary:
    'Class strings that style the headless toggle group as one strip of segments; the module adds no behavior.',
  render: () => {
    defineToggleGroup(); // registers <sb-toggle-group> and <sb-toggle>
    const range = signal('week');
    const layout = signal<readonly string[]>(['bold']);
    return html`<div class="gallery-stack">
      <div class="gallery-stack">
        <h3 class="gallery-label">
          Single, with a disabled segment (pressing the pressed one clears it)
        </h3>
        <sb-toggle-group
          aria-label="Time range"
          class=${segmentedControlClass()}
          type="single"
          value="week"
          @change=${(event: CustomEvent<ToggleGroupChangeDetail>) =>
            range.set(event.detail.value ?? '')}
        >
          <sb-toggle class=${segmentedItemClass()} value="day">Day</sb-toggle>
          <sb-toggle class=${segmentedItemClass()} value="week">Week</sb-toggle>
          <sb-toggle class=${segmentedItemClass()} value="month">Month</sb-toggle>
          <sb-toggle class=${segmentedItemClass()} value="year" disabled>Year</sb-toggle>
        </sb-toggle-group>
        ${readout('Current value', () => range() || '(none)')}
      </div>
      <div class="gallery-stack">
        <h3 class="gallery-label">Multiple</h3>
        <sb-toggle-group
          aria-label="Text style"
          class=${segmentedControlClass()}
          type="multiple"
          value="bold"
          @change=${(event: CustomEvent<ToggleGroupChangeDetail>) =>
            layout.set(event.detail.values)}
        >
          <sb-toggle class=${segmentedItemClass()} value="bold">Bold</sb-toggle>
          <sb-toggle class=${segmentedItemClass()} value="italic">Italic</sb-toggle>
          <sb-toggle class=${segmentedItemClass()} value="underline">Underline</sb-toggle>
        </sb-toggle-group>
        ${readout('Pressed', () => (layout().length > 0 ? layout().join(', ') : '(none)'))}
      </div>
      <div class="gallery-stack">
        <h3 class="gallery-label">Disabled group</h3>
        <sb-toggle-group
          aria-label="View"
          class=${segmentedControlClass()}
          disabled
          type="single"
          value="list"
        >
          <sb-toggle class=${segmentedItemClass()} value="list">List</sb-toggle>
          <sb-toggle class=${segmentedItemClass()} value="grid">Grid</sb-toggle>
        </sb-toggle-group>
      </div>
    </div>`;
  },
};
