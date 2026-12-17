import { defineSwitch, type SwitchConfiguration } from '@statebloom/ui/switch';
import { html, signal } from '@statebloom/view/view';
import { live } from '../live.js';
import { readout } from '../readout.js';
import type { GallerySection } from '../section.js';

/** A switch that keeps its own state, starting at `checked`. */
function stateful(
  label: string,
  checked: boolean,
  extra: Partial<SwitchConfiguration> = {}
): HTMLElement {
  const state = signal(checked);
  return live(
    () =>
      html`<sb-switch
        .configuration=${
          {
            ...extra,
            checked: state(),
            label,
            onChange: (next: boolean) => state.set(next),
          } satisfies SwitchConfiguration
        }
      ></sb-switch>`
  );
}

export const section: GallerySection = {
  id: 'switch',
  title: 'Switch',
  group: 'Forms',
  module: '@statebloom/ui/switch',
  summary: 'A form-associated on/off switch with a required label, toggled by Space or Enter.',
  keys: [
    { keys: 'Space or Enter', action: 'Turn the focused switch on or off.' },
    { keys: 'Tab / Shift+Tab', action: 'Move to the next or previous switch.' },
  ],
  render: () => {
    defineSwitch(); // registers <sb-switch>
    const enabled = signal(true);
    return html`<div class="gallery-stack">
      <div class="gallery-stack">
        <h3 class="gallery-label">States</h3>
        <div class="gallery-row">
          ${stateful('Off', false)} ${stateful('On', true)}
          ${stateful('Disabled, off', false, { disabled: true })}
          ${stateful('Disabled, on', true, { disabled: true })}
        </div>
      </div>
      <div class="gallery-stack gallery-narrow">
        <h3 class="gallery-label">Current value</h3>
        ${live(
          () =>
            html`<sb-switch
              .configuration=${
                {
                  checked: enabled(),
                  label: 'Email notifications',
                  name: 'notifications',
                  onChange: (next: boolean) => enabled.set(next),
                } satisfies SwitchConfiguration
              }
            ></sb-switch>`
        )}
        ${readout('Value', () => (enabled() ? 'on' : 'off'))}
      </div>
      <div class="gallery-stack">
        <h3 class="gallery-label">Hidden label (still the accessible name)</h3>
        ${stateful('Dark mode', false, { hideLabel: true })}
      </div>
    </div>`;
  },
};
