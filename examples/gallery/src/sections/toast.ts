import { button, type ButtonAttributes } from '@statebloom/ui/button';
import { defineToaster, toast } from '@statebloom/view/overlays';
import { html, signal } from '@statebloom/view/view';
import { readout } from '../readout.js';
import type { GallerySection } from '../section.js';

// `data-gallery-close` names the button inside the toast that the browser check clicks to close it,
// because a toast does not close on Escape.
const opens = (close: string): ButtonAttributes => ({
  'data-gallery-open': '',
  'data-gallery-close': close,
});

export const section: GallerySection = {
  id: 'toast',
  title: 'Toast',
  group: 'Feedback',
  module: '@statebloom/view/overlays',
  summary:
    'A short notice raised with toast.success(), toast.error() or toast.critical() and shown by sb-toaster, which renders and styles each toast with its dismiss button.',
  render: () => {
    defineToaster(); // registers <sb-toaster>
    const last = signal('none');
    // One <sb-toaster> shows every toast the page raises; its stack is fixed to the top inline end.
    return html`<div class="gallery-stack">
      <h3 class="gallery-label">Tones, dismissed after five seconds</h3>
      <div class="gallery-row">
        ${button(
          {
            variant: 'outline',
            attrs: opens('Dismiss'),
            on: { click: () => toast.success('Changes saved.') },
          },
          'Show success'
        )}
        ${button(
          {
            variant: 'outline',
            attrs: opens('Dismiss'),
            on: { click: () => toast.error('Could not save changes. Try again.') },
          },
          'Show error'
        )}
      </div>
      <h3 class="gallery-label">With an action</h3>
      <div class="gallery-row">
        ${button(
          {
            variant: 'outline',
            attrs: opens('Undo'),
            on: {
              click: () =>
                toast.success('Message archived.', {
                  action: { label: 'Undo', onClick: () => last.set('Undo') },
                }),
            },
          },
          'Archive message'
        )}
      </div>
      <h3 class="gallery-label">Persistent until dismissed</h3>
      <div class="gallery-row">
        ${button(
          {
            variant: 'outline',
            attrs: opens('Dismiss'),
            on: {
              click: () => toast.critical('Sync stopped. Your changes are kept on this device.'),
            },
          },
          'Show persistent error'
        )}
      </div>
      ${readout('Last action', () => last())}
      <sb-toaster></sb-toaster>
    </div>`;
  },
};
