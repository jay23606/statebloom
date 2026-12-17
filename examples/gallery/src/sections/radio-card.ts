import { defineRadioGroup, type RadioGroupChangeDetail } from '@statebloom/view';
import { radioCardClass, radioGroupCardClass } from '@statebloom/ui/radio-card';
import { html, signal } from '@statebloom/view/view';
import { readout } from '../readout.js';
import type { GallerySection } from '../section.js';

export const section: GallerySection = {
  id: 'radio-card',
  title: 'Radio card',
  group: 'Selection',
  module: '@statebloom/ui/radio-card',
  summary:
    'Class strings that turn the headless radio group into a grid of selectable cards; the module adds no behavior.',
  keys: [
    {
      keys: 'Arrow Down / Arrow Right',
      action: 'Select the next card and move to it. Arrow Right is swapped in right-to-left.',
    },
    {
      keys: 'Arrow Up / Arrow Left',
      action: 'Select the previous card and move to it. Arrow Left is swapped in right-to-left.',
    },
    { keys: 'Space', action: 'Select the focused card.' },
    {
      keys: 'Tab / Shift+Tab',
      action: 'Move into the group on the selected card, and out of it; the group is one tab stop.',
    },
  ],
  render: () => {
    defineRadioGroup(); // registers <sb-radio-group> and <sb-radio>
    const plan = signal('pro');
    const whole = signal('');
    return html`<div class="gallery-stack">
      <div class="gallery-stack">
        <h3 class="gallery-label">Cards with a disabled option</h3>
        <sb-radio-group
          aria-label="Plan"
          class=${radioGroupCardClass()}
          name="plan"
          value="pro"
          @change=${(event: CustomEvent<RadioGroupChangeDetail>) => plan.set(event.detail.value)}
        >
          <sb-radio class=${radioCardClass()} value="free">Free: one project</sb-radio>
          <sb-radio class=${radioCardClass()} value="pro">Pro: unlimited projects</sb-radio>
          <sb-radio class=${radioCardClass()} value="team">Team: shared workspace</sb-radio>
          <sb-radio class=${radioCardClass()} value="enterprise" disabled>
            Enterprise: contact sales
          </sb-radio>
        </sb-radio-group>
        ${readout('Current value', () => plan())}
      </div>
      <div class="gallery-stack">
        <h3 class="gallery-label">Nothing selected</h3>
        <sb-radio-group
          aria-label="Delivery"
          class=${radioGroupCardClass()}
          name="delivery"
          @change=${(event: CustomEvent<RadioGroupChangeDetail>) => whole.set(event.detail.value)}
        >
          <sb-radio class=${radioCardClass()} value="standard">Standard delivery</sb-radio>
          <sb-radio class=${radioCardClass()} value="express">Express delivery</sb-radio>
        </sb-radio-group>
        ${readout('Current value', () => whole() || '(none)')}
      </div>
      <div class="gallery-stack">
        <h3 class="gallery-label">Disabled group</h3>
        <sb-radio-group
          aria-label="Billing cycle"
          class=${radioGroupCardClass()}
          disabled
          value="yearly"
        >
          <sb-radio class=${radioCardClass()} value="monthly">Monthly</sb-radio>
          <sb-radio class=${radioCardClass()} value="yearly">Yearly</sb-radio>
        </sb-radio-group>
      </div>
    </div>`;
  },
};
