import { progress, type ProgressSize } from '@statebloom/ui/progress';
import { html } from '@statebloom/view/view';
import type { GallerySection } from '../section.js';

const VALUES: ReadonlyArray<number> = [0, 25, 60, 100];
const SIZES: ReadonlyArray<[ProgressSize, string]> = [
  ['sm', 'Small'],
  ['md', 'Medium'],
  ['lg', 'Large'],
];

export const section: GallerySection = {
  id: 'progress',
  title: 'Progress',
  group: 'Feedback',
  module: '@statebloom/ui/progress',
  summary:
    'A progress bar with a determinate value or an indeterminate animation, in three track sizes.',
  render: () =>
    html`<div class="gallery-stack gallery-narrow">
      <div class="gallery-stack">
        <h3 class="gallery-label">Determinate</h3>
        ${VALUES.map((value) => progress({ label: `Upload, ${value} percent`, value }))}
      </div>
      <div class="gallery-stack">
        <h3 class="gallery-label">Custom maximum</h3>
        ${progress({ label: 'Reviewed, 3 of 8 files', max: 8, value: 3 })}
      </div>
      <div class="gallery-stack">
        <h3 class="gallery-label">Indeterminate</h3>
        ${progress({ indeterminate: true, label: 'Syncing' })}
      </div>
      <div class="gallery-stack">
        <h3 class="gallery-label">Sizes</h3>
        ${SIZES.map(([size, name]) =>
          progress({ label: `${name} track, 40 percent`, size, value: 40 })
        )}
      </div>
    </div>`,
};
