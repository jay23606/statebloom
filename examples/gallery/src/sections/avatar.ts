import { defineAvatar, type AvatarConfiguration } from '@statebloom/ui/avatar';
import { html } from '@statebloom/view/view';
import type { GallerySection } from '../section.js';

// An inline SVG, so the demo makes no request. A `data:` image is not governed by `style-src`.
const IMAGE_SRC = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" fill="#6b7fd7"/><circle cx="24" cy="19" r="8" fill="#f4f4f8"/><path d="M8 48a16 16 0 0 1 32 0z" fill="#f4f4f8"/></svg>'
)}`;

const SIZES: ReadonlyArray<[AvatarConfiguration['size'], string]> = [
  ['sm', 'Small'],
  ['md', 'Medium'],
  ['lg', 'Large'],
];

export const section: GallerySection = {
  id: 'avatar',
  title: 'Avatar',
  group: 'Data display',
  module: '@statebloom/ui/avatar',
  summary: 'A round image that falls back to initials, in three sizes.',
  render: () => {
    defineAvatar(); // registers <sb-avatar>
    return html`<div class="gallery-stack">
      <div class="gallery-stack">
        <h3 class="gallery-label">Image</h3>
        <div class="gallery-row">
          ${SIZES.map(
            ([size, label]) =>
              html`<sb-avatar
                .configuration=${{ alt: `${label} avatar of Ada Lovelace`, size, src: IMAGE_SRC }}
              ></sb-avatar>`
          )}
        </div>
      </div>
      <div class="gallery-stack">
        <h3 class="gallery-label">Initials fallback</h3>
        <div class="gallery-row">
          ${SIZES.map(
            ([size, label]) =>
              html`<sb-avatar
                .configuration=${{ alt: `${label} avatar of Grace Hopper`, initials: 'GH', size }}
              ></sb-avatar>`
          )}
        </div>
      </div>
      <div class="gallery-stack">
        <h3 class="gallery-label">Icon fallback</h3>
        <div class="gallery-row">
          ${SIZES.map(
            ([size, label]) =>
              html`<sb-avatar
                .configuration=${{ alt: `${label} avatar of a guest`, size }}
              ></sb-avatar>`
          )}
        </div>
      </div>
      <div class="gallery-stack">
        <h3 class="gallery-label">Decorative, beside a visible name</h3>
        <div class="gallery-row">
          <sb-avatar .configuration=${{ initials: 'AT' }}></sb-avatar>
          <span>Alan Turing</span>
        </div>
      </div>
    </div>`;
  },
};
