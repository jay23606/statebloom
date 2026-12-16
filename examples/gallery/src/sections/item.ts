import { badge } from '@statebloom/ui/badge';
import { button } from '@statebloom/ui/button';
import { defineAvatar } from '@statebloom/ui/avatar';
import { item } from '@statebloom/ui/item';
import { html } from '@statebloom/view/view';
import type { GallerySection } from '../section.js';

export const section: GallerySection = {
  id: 'item',
  title: 'Item',
  group: 'Data display',
  module: '@statebloom/ui/item',
  summary:
    'A list row with optional media, a title, a description and trailing actions; it stacks when its container is narrow.',
  render: () => {
    defineAvatar(); // registers <sb-avatar>, used as the media
    const media = html`<sb-avatar .configuration=${{ initials: 'AL', size: 'sm' }}></sb-avatar>`;
    return html`<div class="gallery-stack">
      <div class="gallery-stack">
        <h3 class="gallery-label">Title only</h3>
        ${item({ title: 'Quarterly report' })}
      </div>
      <div class="gallery-stack">
        <h3 class="gallery-label">Media, title and description</h3>
        ${item({
          description: 'Mathematician and first programmer.',
          media,
          title: 'Ada Lovelace',
        })}
      </div>
      <div class="gallery-stack">
        <h3 class="gallery-label">With actions</h3>
        ${item({
          actions: html`${badge({ tone: 'success' }, 'Active')}
          ${button({ size: 'sm', variant: 'outline' }, 'Edit')}`,
          description: 'Last updated yesterday.',
          media,
          title: 'Research team',
        })}
      </div>
      <div class="gallery-stack">
        <h3 class="gallery-label">Heading as title, in a narrow container</h3>
        <div class="gallery-narrow">
          ${item({
            actions: button({ size: 'sm', variant: 'ghost' }, 'Open'),
            description: 'A title that is long enough to be cut off by the available width.',
            media,
            title: html`<h4 class="font-semibold text-app-fg truncate">
              Annual calibration summary for the northern facility
            </h4>`,
          })}
        </div>
      </div>
    </div>`;
  },
};
