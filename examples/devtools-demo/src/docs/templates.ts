// The code samples of the docs site's Templates page (site/src/pages/templates.astro), each a
// `docgen-example` region (site/scripts/lib/doc-examples.mjs) the page prints as is.
// templates.test.ts checks what the page says each one does.
import { cx, defineView, html, keyedRepeat, signal } from '@statebloom/view';

// docgen-example:start bindings
export const NameField = defineView({
  tag: 'docs-name-field',
  state: () => ({ name: signal(''), saved: signal(false) }),
  template: ({ name, saved }) => html`
    <label>
      Name
      <input
        .value=${name()}
        @input=${(event: Event) => name.set((event.target as HTMLInputElement).value)}
      />
    </label>
    <button type="button" ?disabled=${name() === ''} @click=${() => saved.set(true)}>Save</button>
    <p>${saved() ? `Saved ${name()}` : 'Not saved yet'}</p>
  `,
});
// docgen-example:end bindings

// docgen-example:start static-list
export const TagList = defineView({
  tag: 'docs-tag-list',
  properties: { tags: [] as string[] },
  state: () => ({}),
  template: (_state, { tags }) =>
    html`<ul>
      ${tags().map((tag) => html`<li>${tag}</li>`)}
    </ul>`,
});
// docgen-example:end static-list

// docgen-example:start keyed-list
export interface Row {
  id: string;
  title: string;
}

export const RowEditor = defineView({
  tag: 'docs-row-editor',
  properties: { rows: [] as Row[], onRename: (_id: string, _title: string) => {} },
  state: () => ({}),
  template: (_state, { rows, onRename }) => html`
    <ul>
      ${keyedRepeat(
        rows(),
        (row) => row.id,
        (row) =>
          html`<li>
            <input
              aria-label="Title"
              .value=${row.title}
              @input=${(event: Event) => onRename()(row.id, (event.target as HTMLInputElement).value)}
            />
          </li>`
      )}
    </ul>
  `,
});
// docgen-example:end keyed-list

// docgen-example:start cx
export const SaveButton = defineView({
  tag: 'docs-save-button',
  props: { active: false, size: 'md' },
  state: () => ({}),
  template: (_state, { active, size }) => html`
    <button
      type="button"
      class=${cx('btn', { 'btn--active': active() }, size() === 'lg' && 'btn--lg')}
    >
      Save
    </button>
  `,
});
// docgen-example:end cx
