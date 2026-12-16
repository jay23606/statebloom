import {
  menuContentClass,
  menuItemClass,
  menuLabelClass,
  menuSeparatorClass,
  menuTriggerClass,
} from '@statebloom/ui/menu';
import { defineMenu } from '@statebloom/view/overlays';
import { html, signal, type TemplateResult } from '@statebloom/view/view';
import { readout } from '../readout.js';
import type { GallerySection } from '../section.js';

export const section: GallerySection = {
  id: 'menu',
  title: 'Menu',
  group: 'Overlays',
  module: '@statebloom/ui/menu',
  summary:
    'Class strings for the headless sb-menu: a button that opens a list of actions, with groups, separators and disabled items.',
  render: () => {
    defineMenu(); // registers <sb-menu>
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

    // <sb-menu> has one level: it supports groups, separators and disabled items, not submenus
    // (the menubar section shows a submenu).
    return html`<div class="gallery-stack">
      <h3 class="gallery-label">Dropdown with groups and a disabled item</h3>
      <div class="gallery-row">
        <sb-menu>
          <button type="button" data-menu-trigger data-gallery-open class=${menuTriggerClass()}>
            Document actions
          </button>
          <div data-menu-content class=${menuContentClass()}>
            <div role="group" aria-labelledby="menu-group-edit">
              <div id="menu-group-edit" class=${menuLabelClass()}>Edit</div>
              ${item('Rename')} ${item('Duplicate')} ${item('Move to folder')}
            </div>
            <div role="separator" class=${menuSeparatorClass()}></div>
            <div role="group" aria-labelledby="menu-group-share">
              <div id="menu-group-share" class=${menuLabelClass()}>Share</div>
              ${item('Copy link')} ${item('Export as PDF')}
            </div>
            <div role="separator" class=${menuSeparatorClass()}></div>
            <button type="button" data-menu-item aria-disabled="true" class=${menuItemClass()}>
              Archive (needs owner access)
            </button>
          </div>
        </sb-menu>
        <sb-menu placement="bottom-end">
          <button type="button" data-menu-trigger data-gallery-open class=${menuTriggerClass()}>
            Sort by
          </button>
          <div data-menu-content class=${menuContentClass()}>
            ${item('Name')} ${item('Date modified')} ${item('Size')}
          </div>
        </sb-menu>
      </div>
      ${readout('Last action', () => last())}
    </div>`;
  },
};
