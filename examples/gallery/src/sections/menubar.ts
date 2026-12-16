import {
  menubarClass,
  menubarTriggerClass,
  menuContentClass,
  menuItemClass,
  menuSeparatorClass,
} from '@statebloom/ui/menu';
import { defineMenubar } from '@statebloom/view/overlays';
import { html, signal, type TemplateResult } from '@statebloom/view/view';
import { readout } from '../readout.js';
import type { GallerySection } from '../section.js';

export const section: GallerySection = {
  id: 'menubar',
  title: 'Menubar',
  group: 'Navigation',
  module: '@statebloom/ui/menu',
  summary:
    'Class strings for the headless sb-menubar: a row of menus moved through with the arrow keys, with submenus and disabled items.',
  render: () => {
    defineMenubar(); // registers <sb-menubar>
    const last = signal('none');
    const item = (label: string): TemplateResult =>
      html`<button
        type="button"
        data-menu-item
        class=${menuItemClass()}
        @click=${() => last.set(label)}
      >
        ${label}
      </button>`;
    const separator = html`<div role="separator" class=${menuSeparatorClass()}></div>`;

    // Each popup is a direct child of the item that opens it, and each item a direct child of its
    // popup (the menubar finds them with `:scope >`), so there are no groups here.
    return html`<div class="gallery-stack">
      <sb-menubar aria-label="Document" class=${menubarClass()}>
        <div data-menubar-item data-gallery-open class=${menubarTriggerClass()}>
          File
          <div data-menu-content class=${menuContentClass()}>
            ${item('New document')}
            <div data-menu-item class=${menuItemClass()}>
              Open recent
              <div data-menu-content class=${menuContentClass()}>
                ${item('Budget.csv')} ${item('Notes.txt')} ${item('Roadmap.md')}
              </div>
            </div>
            ${separator}
            <div data-menu-item aria-disabled="true" class=${menuItemClass()}>
              Print (no printer)
            </div>
          </div>
        </div>
        <div data-menubar-item data-gallery-open class=${menubarTriggerClass()}>
          Edit
          <div data-menu-content class=${menuContentClass()}>
            ${item('Undo')} ${item('Redo')} ${separator} ${item('Cut')} ${item('Copy')}
            ${item('Paste')}
          </div>
        </div>
        <div data-menubar-item data-gallery-open class=${menubarTriggerClass()}>
          View
          <div data-menu-content class=${menuContentClass()}>
            ${item('Zoom in')} ${item('Zoom out')} ${separator} ${item('Show ruler')}
          </div>
        </div>
      </sb-menubar>
      ${readout('Last action', () => last())}
    </div>`;
  },
};
