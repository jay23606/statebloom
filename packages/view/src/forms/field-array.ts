// Field-array primitive: a stateless lit-html template function (the same shape as field.ts) that
// renders only the chrome of add/remove repeated field groups (`<fieldset>`/`<legend>`, rows, a
// Remove button per row, one Add button); the array's data stays in the concrete form's `Draft`.
// Rationale is in packages/view/DESIGN.md. Draft wiring goes straight to the form's `updateDraft`:
//
// ```ts
// interface ChecklistDraft { items: readonly string[] }
// // inside a FormAssociatedElement<_, ChecklistDraft, _> subclass's template():
// fieldArray({
//   legend: 'Checklist items',
//   items: this.draft.items,
//   onAdd: () => this.updateDraft({ items: [...this.draft.items, ''] }),
//   onRemove: (index) =>
//     this.updateDraft({ items: this.draft.items.filter((_, i) => i !== index) }),
//   renderItem: (value, index) =>
//     field(
//       { id: `checklist-item-${index}`, label: `Item ${index + 1}` },
//       (b) => html`<input
//         id=${b.id}
//         .value=${value}
//         @input=${(e: Event) => {
//           const next = [...this.draft.items];
//           next[index] = (e.currentTarget as HTMLInputElement).value;
//           this.updateDraft({ items: next });
//         }}
//       />`
//     ),
// });
// ```
//
// Rules:
//   - Derive each row's `field()` id from its current index so derived ids never collide.
//   - Pass `key` when a row holds state its template does not rewrite on every render; without it
//     rows match DOM by position and removing a row leaves that state on the next item.
// - Imports only `lit-html` and `keyedRepeat` (`statebloom-layering-check`). Copy is
//     caller-supplied; the defaults ('Add' / `Remove item N`) stay calm and neutral.
import { html, type TemplateResult } from 'lit-html';
import { cx } from '../cx.js';
import { keyedRepeat, type KeyedRepeatKeyFn } from '../template-directives.js';
import { formClasses } from './form-associated-element.js';

/** Options accepted by {@link fieldArray}. */
export interface FieldArrayOptions<T> {
  /** Neutral label for the Add button. Default: `'Add'`. */
  readonly addLabel?: string | undefined;
  /** Escape-hatch extra classes on the `<fieldset>`, appended after the primitive's own (§9). */
  readonly class?: string | undefined;
  /** The current array of row data, owned by the caller's `Draft`, not by this primitive. */
  readonly items: ReadonlyArray<T>;
  /**
   * Identifies each row's item, so a row's DOM follows its item when rows are removed, inserted or
   * reordered. Without it rows are matched to DOM by position: removing a row keeps the DOM of the
   * rows before it and points it at the next item, so any state the row's template does not write
   * on every render lands on the wrong row: the text of an uncontrolled `<textarea>`, a chosen file,
   * an open `<details>`, a nested stateful element's own draft. Pass a key whenever a row holds such
   * state; a row whose controls are fully controlled (`.value=${value}`, as in the file header)
   * renders correctly either way. Return a value unique within `items` and stable for the item's
   * life, such as its id, never the index.
   */
  readonly key?: KeyedRepeatKeyFn<T> | undefined;
  /** The group's accessible name, rendered as the `<legend>`. */
  readonly legend: string;
  /** Invoked when the Add button is activated. Typically appends a new row to the caller's draft array. */
  readonly onAdd: () => void;
  /** Invoked with a row's index when its Remove button is activated. Typically filters that index out
   * of the caller's draft array. */
  readonly onRemove: (index: number) => void;
  /** Per-row accessible label for that row's Remove button. Default: `` `Remove item ${index + 1}` ``. */
  readonly removeLabel?: ((index: number) => string) | undefined;
  /** Renders one row's field(s) given its current value and index. The row's own `field()`/control
   * `id`s must be derived from `index` (see file header) to stay unique across rows. */
  readonly renderItem: (item: T, index: number) => TemplateResult;
}

const DEFAULT_ADD_LABEL = 'Add';
const defaultRemoveLabel = (index: number): string => `Remove item ${index + 1}`;

/**
 * The field-array primitive: a `<fieldset>` of repeated row groups with Add/Remove controls.
 * Stateless: the caller supplies `items` and reacts to `onAdd`/`onRemove` by updating its own draft
 * (see the draft-wiring pattern in the file header).
 */
export function fieldArray<T>(options: FieldArrayOptions<T>): TemplateResult {
  const {
    addLabel,
    class: extra,
    items,
    key,
    legend,
    onAdd,
    onRemove,
    removeLabel,
    renderItem,
  } = options;
  const resolveRemoveLabel = removeLabel ?? defaultRemoveLabel;
  // `items-center` (not `items-start`): the Remove button aligns to the vertical middle of its row's
  // control instead of the row's top. With `items-start`, a `renderItem` that stacks a label above
  // its input (the field() composition this primitive documents) pulls Remove level with the label
  // rather than the input it removes. For a single-line control the two are identical.
  //
  // `has-[:user-invalid]:` is relational: the row reacts when it contains an invalid control,
  // whatever `renderItem` rendered inside it (checkbox, input, a whole nested `field()`), with no JS
  // computing a parent class. Ring, not border: a border would need extra padding to avoid clipping
  // the row's own content and could shift layout; a ring paints outside the box without reflow.
  const row = (item: T, index: number): TemplateResult => html`
    <div
      class="flex items-center gap-3 rounded-[var(--radius-md)] has-[:user-invalid]:ring-1 has-[:user-invalid]:ring-[color:var(--danger-strong)]"
    >
      <div class="flex-1">${renderItem(item, index)}</div>
      <button
        aria-label=${resolveRemoveLabel(index)}
        class=${cx(formClasses.button, formClasses.buttonGhost)}
        type="button"
        @click=${() => onRemove(index)}
      >
        Remove
      </button>
    </div>
  `;

  return html`
    <fieldset class=${cx('space-y-3', extra)}>
      <legend class=${formClasses.label}>${legend}</legend>
      ${key === undefined ? items.map(row) : keyedRepeat(items, key, row)}
      <button
        class=${cx(formClasses.button, formClasses.buttonOutline)}
        type="button"
        @click=${onAdd}
      >
        ${addLabel ?? DEFAULT_ADD_LABEL}
      </button>
    </fieldset>
  `;
}
