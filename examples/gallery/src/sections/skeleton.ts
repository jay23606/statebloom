import { skeleton } from '@statebloom/ui/skeleton';
import { html } from '@statebloom/view/view';
import type { GallerySection } from '../section.js';

export const section: GallerySection = {
  id: 'skeleton',
  title: 'Skeleton',
  group: 'Feedback',
  module: '@statebloom/ui/skeleton',
  summary:
    'A decorative placeholder shape for content that is still loading: a text line, a block or a circle.',
  render: () =>
    html`<div class="gallery-stack">
      <div class="gallery-stack gallery-narrow">
        <h3 class="gallery-label">Text</h3>
        ${skeleton()} ${skeleton()} ${skeleton({ class: 'w-1/2' })}
      </div>
      <div class="gallery-stack gallery-narrow">
        <h3 class="gallery-label">Block</h3>
        ${skeleton({ variant: 'block' })} ${skeleton({ variant: 'block', class: 'h-40' })}
      </div>
      <div class="gallery-stack">
        <h3 class="gallery-label">Circle</h3>
        <div class="gallery-row">
          ${skeleton({ variant: 'circle' })} ${skeleton({ variant: 'circle', class: 'h-12 w-12' })}
        </div>
      </div>
      <div class="gallery-stack gallery-narrow">
        <h3 class="gallery-label">Composed: a list row</h3>
        <div class="gallery-row">
          ${skeleton({ variant: 'circle' })}
          <div class="gallery-stack">${skeleton({ class: 'w-1/2' })} ${skeleton()}</div>
        </div>
      </div>
    </div>`,
};
