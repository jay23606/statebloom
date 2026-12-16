import {
  contextMenuTriggerClass,
  menuContentClass,
  menuItemClass,
  menuSeparatorClass,
} from '@statebloom/ui/menu';
import { defineContextMenu } from '@statebloom/view/overlays';
import { html, signal, type TemplateResult } from '@statebloom/view/view';
import { readout } from '../readout.js';
import type { GallerySection } from '../section.js';

export const section: GallerySection = {
  id: 'context-menu',
  title: 'Context menu',
  group: 'Overlays',
  module: '@statebloom/ui/menu',
  summary:
    'Class strings for the headless sb-context-menu: a target area that opens a menu of actions on right-click or from the keyboard.',
  render: () => {
    defineContextMenu(); // registers <sb-context-menu>
    const last = signal('none');
    const item = (label: string): TemplateResult =>
      html`<button
        type="button"
        data-context-menu-item
        class=${menuItemClass()}
        @click=${() => last.set(label)}
      >
        ${label}
      </button>`;

    // No `data-gallery-open` here: the menu opens on right-click (`contextmenu`), Shift+F10, the
    // ContextMenu key, Enter or Space, never on a plain click, and the element has no method that
    // opens it, so the click-driven overlay check cannot open it.
    return html`<div class="gallery-stack gallery-narrow">
      <h3 class="gallery-label">Right-click the area, or focus it and press Enter or Shift+F10</h3>
      <sb-context-menu>
        <div data-context-menu-trigger class=${contextMenuTriggerClass()}>Quarterly report.pdf</div>
        <div data-context-menu-content class=${menuContentClass()}>
          ${item('Open')} ${item('Rename')} ${item('Download')}
          <div role="separator" class=${menuSeparatorClass()}></div>
          <button
            type="button"
            data-context-menu-item
            aria-disabled="true"
            class=${menuItemClass()}
          >
            Delete (read-only file)
          </button>
        </div>
      </sb-context-menu>
      ${readout('Last action', () => last())}
    </div>`;
  },
};
