import { defineInput, type InputConfiguration } from '@statebloom/ui/input';
import { html } from '@statebloom/view/view';
import type { GallerySection } from '../section.js';

const FIELDS: ReadonlyArray<[string, InputConfiguration]> = [
  [
    'Default',
    {
      label: 'Full name',
      name: 'full-name',
      autocomplete: 'name',
      placeholder: 'Ada Lovelace',
      hint: 'As it appears on your account.',
    },
  ],
  [
    'Invalid',
    {
      label: 'Email',
      name: 'email',
      type: 'email',
      autocomplete: 'email',
      value: 'ada@example',
      invalid: true,
      errorMessage: 'Enter an email address with a domain, such as name@example.com.',
    },
  ],
  [
    'Disabled',
    {
      label: 'Workspace',
      name: 'workspace',
      value: 'Research',
      disabled: true,
      hint: 'Set by your administrator.',
    },
  ],
];

export const section: GallerySection = {
  id: 'input',
  title: 'Input',
  group: 'Forms',
  module: '@statebloom/ui/input',
  summary:
    'A labelled single-line text field, form-associated, with hint text and an error message wired to the control.',
  render: () => {
    // Registers <sb-input>. Idempotent, so another section may call it too.
    defineInput();
    return html`<div class="gallery-grid">
      ${FIELDS.map(
        ([label, configuration]) =>
          html`<div class="gallery-stack gallery-narrow">
            <h3 class="gallery-label">${label}</h3>
            <sb-input .configuration=${configuration}></sb-input>
          </div>`
      )}
    </div>`;
  },
};
