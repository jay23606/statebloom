import { defineTextarea, type TextareaConfiguration } from '@statebloom/ui/textarea';
import { html, signal } from '@statebloom/view/view';
import { live } from '../live.js';
import { readout } from '../readout.js';
import type { GallerySection } from '../section.js';

const FIELDS: ReadonlyArray<[string, TextareaConfiguration]> = [
  [
    'Default, with a hint',
    {
      label: 'Description',
      name: 'description',
      placeholder: 'What does this project do?',
      hint: 'Plain text. Visible to everyone in the workspace.',
    },
  ],
  ['Required, taller', { label: 'Release notes', name: 'notes', required: true, rows: 5 }],
  [
    'Maximum length, with the limit in the hint',
    {
      label: 'Short bio',
      name: 'bio',
      maxLength: 80,
      hint: 'Up to 80 characters.',
      value: 'Mathematician and writer.',
    },
  ],
  [
    'Invalid',
    {
      label: 'Feedback',
      name: 'feedback',
      value: 'ok',
      invalid: true,
      errorMessage: 'Write at least 10 characters so the team can act on it.',
    },
  ],
  [
    'Disabled',
    {
      label: 'Audit log',
      name: 'audit',
      value: 'Locked while the review is open.',
      disabled: true,
    },
  ],
  ['Hidden label', { label: 'Comment', hideLabel: true, placeholder: 'Add a comment' }],
  ['Small', { label: 'Note', name: 'note-sm', size: 'sm' }],
  ['Large', { label: 'Summary', name: 'summary-lg', size: 'lg' }],
];

export const section: GallerySection = {
  id: 'textarea',
  title: 'Textarea',
  group: 'Forms',
  module: '@statebloom/ui/textarea',
  summary:
    'A labelled multi-line text field, form-associated, with hint text and an error message wired to the control.',
  keys: [
    { keys: 'Tab / Shift+Tab', action: 'Move to the next or previous field.' },
    { keys: 'Enter', action: 'Start a new line.' },
  ],
  render: () => {
    defineTextarea(); // registers <sb-textarea>
    const text = signal('Draft reply');
    return html`<div class="gallery-stack">
      <div class="gallery-grid">
        ${FIELDS.map(
          ([title, configuration]) =>
            html`<div class="gallery-stack gallery-narrow">
              <h3 class="gallery-label">${title}</h3>
              <sb-textarea .configuration=${configuration}></sb-textarea>
            </div>`
        )}
      </div>
      <div class="gallery-stack gallery-narrow">
        <h3 class="gallery-label">Controlled, with the current value</h3>
        ${live(
          () =>
            html`<sb-textarea
              .configuration=${
                {
                  controlled: true,
                  label: 'Reply',
                  onInput: (value: string) => text.set(value),
                  value: text(),
                } satisfies TextareaConfiguration
              }
            ></sb-textarea>`
        )}
        ${readout('Characters', () => String(text().length))}
      </div>
    </div>`;
  },
};
