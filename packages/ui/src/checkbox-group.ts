// Checkbox Group: a labelled `<fieldset>` of `checkbox.ts` items with a "select all" summary
// checkbox (the closest analog is Radix Themes' `Checkbox.Group`). It adds behaviour, not just a
// visual variant. Design reasoning: packages/ui/DESIGN.md, "checkbox-group.ts".
//
// Pattern: WAI-ARIA APG "Checkbox" (https://www.w3.org/WAI/ARIA/apg/patterns/checkbox/), mixed-state
// example. Markup: `<fieldset><legend>{label}</legend>{summary checkbox}{item checkboxes}</fieldset>`.
//
// What the group owns: the summary's derived state (all checked -> checked, none -> unchecked,
// some -> indeterminate) and the toggle-all commit. What stays the caller's job: what the items
// mean, the item set (`update()` changes checked/disabled state only), and the accessible name.
//
// Rules:
//   - `label` is required with no default: it is call-site copy (as `dialog.ts`'s
//     `DialogAction.label`).
//   - Disabled: `<fieldset disabled>` is set, and `disabled` is also passed to every item's own
//     configuration, because jsdom does not cascade a fieldset's disabled state to custom elements.
//   - Toggle-all sets every non-disabled item to the summary's new value and leaves disabled items
//     untouched.
//   - Tag ownership: `tag` names the tag `CheckboxElement` is registered under. A host that bound it
//     to its own tag must pass that tag (one constructor, one tag per registry). Registration goes
//     through the guarded, idempotent `defineFormElement`.
//   - It returns an imperative handle, not a template: the item tag is a runtime value, which a
//     lit-html template cannot render, so items are built with `document.createElement(tag)`.
import { tag as resolveTag } from '@statebloom/view/view';
import { cn } from './cn.js';
import {
  defineCheckbox,
  type CheckboxConfiguration,
  type CheckboxElement,
  type CheckboxVariant,
} from './checkbox.js';

/** One item in a {@link checkboxGroup}. */
export interface CheckboxGroupItem {
  readonly checked: boolean;
  /** Disabled items are skipped by the summary's toggle-all and rendered disabled individually,
   * independent of {@link CheckboxGroupOptions.disabled}, which disables the whole group. */
  readonly disabled?: boolean;
  readonly label: string;
  readonly testId?: string;
  /** Stable identity for this item, matched against on every `update()`/toggle, and the value the
   * item contributes to an owning `<form>` when checked (see {@link CheckboxGroupOptions.name}). */
  readonly value: string;
}

/** The three-way derived summary state; see {@link checkboxGroupSummaryState}. Uses the same
 * vocabulary as `checkbox.ts`'s `data-state`/`aria-checked` (see that file's header), kept as its own
 * local type rather than importing checkbox.ts's internal (unexported) state type. */
export type CheckboxGroupSummaryState = 'checked' | 'indeterminate' | 'unchecked';

/** Options for `checkboxGroup()`. */
export interface CheckboxGroupOptions {
  /** Escape-hatch extra classes on the `<fieldset>`: the override contract (§2/§9). */
  readonly class?: string;
  /** Disables the whole group (every item, including the summary). See the file header for why this
   * is threaded explicitly into each item's own `disabled` rather than relying solely on native
   * `<fieldset disabled>` cascading. */
  readonly disabled?: boolean;
  /** The controlled item set at construction. See `update()`'s doc comment for how later updates
   * apply to this set. */
  readonly items: readonly CheckboxGroupItem[];
  /** The group's accessible name, rendered as the `<fieldset>`'s `<legend>`. Required, no default
   * (see file header: call-site-specific copy, the same stance `dialog.ts`'s `DialogAction.label` takes). */
  readonly label: string;
  /** Form field name every item checkbox submits under: inside a `<form>`, each checked,
   * non-disabled item contributes `name=item.value`, like a native group of same-named checkboxes. The
   * summary checkbox never submits. Omit it and the group contributes nothing to a form. */
  readonly name?: string;
  /** Called with the full next item array after every commit, either a summary toggle-all or a single item
   * toggle. The group re-renders itself from this same array; a caller that also wants to own the
   * array (e.g. to persist it) may pass it straight back via `update()`. */
  readonly onChange: (items: readonly CheckboxGroupItem[]) => void;
  /** Accessible name for the summary ("select all") checkbox. Default `'Select all'`. */
  readonly selectAllLabel?: string;
  /** Tag `CheckboxElement` is (or will be) registered under; see the file header on tag ownership.
   * Defaults to the resolved default checkbox tag. A host that already bound its own tag must pass it. */
  readonly tag?: `${string}-${string}`;
  /** `data-testid` on the `<fieldset>`; per-item ids come from {@link CheckboxGroupItem.testId}, and
   * the summary's is `${testId}.select-all` when both are supplied. */
  readonly testId?: string;
  /** Threaded onto every rendered checkbox (summary + items); see `checkbox.ts`'s `CheckboxVariant`.
   * Default `'default'`. */
  readonly variant?: CheckboxVariant;
}

/** The handle a caller drives a {@link checkboxGroup} through, the same shape as `dialog.ts`'s
 * `DialogHandle` (`element`/`update`/`destroy`), adapted for an inline (non-overlay) composition:
 * `element` is returned rather than auto-appended to `document.body`, since a checkbox group has no
 * portal/anchoring concern of its own. */
export interface CheckboxGroupHandle {
  /** Remove the group from the DOM. Idempotent. */
  destroy(): void;
  /** The `<fieldset>` host. Append it wherever the caller wants the group to render. */
  readonly element: HTMLFieldSetElement;
  /**
   * Replace the controlled items and re-render every checkbox + the derived summary. Scoped to the
   * item set the group was constructed with (matched by `value`): an item whose `value` was not
   * present at construction is ignored, and a construction-time item missing from `next` is left as
   * it was. The set of items itself (not just their `checked`/`disabled`) cannot be changed (see the
   * file header on what the group owns).
   *
   * Every checkbox is updated in place: a state change does not replace the DOM node, so a reference
   * to a queried `[role="checkbox"]` element stays valid across a call to `update()` or a click on a
   * different checkbox in the group, and focus is never disturbed.
   */
  update(next: readonly CheckboxGroupItem[]): void;
}

/**
 * Derive the three-way summary state from a set of items, the pure fold this primitive exists to
 * own (see the file header on what the group owns). An empty item set is `'unchecked'` (there is
 * nothing to be indeterminate about), matching a native "select all" checkbox with no rows: it does
 * not render as checked.
 */
// Disabled items are excluded from the fold: "select all" means "all available items", the same
// posture `radio-group.ts`'s arrow navigation takes toward its disabled members (skipped, not
// counted). Toggle-all (below) never touches a disabled item's `checked`, so including it in the
// denominator would make `'checked'` unreachable for the lifetime of the group whenever any disabled
// item starts unchecked.
export function checkboxGroupSummaryState(
  items: readonly Pick<CheckboxGroupItem, 'checked' | 'disabled'>[]
): CheckboxGroupSummaryState {
  const eligible = items.filter((item) => item.disabled !== true);
  if (eligible.length === 0) return 'unchecked';
  const checkedCount = eligible.filter((item) => item.checked).length;
  if (checkedCount === 0) return 'unchecked';
  if (checkedCount === eligible.length) return 'checked';
  return 'indeterminate';
}

const fieldsetClass = 'flex flex-col gap-2 rounded-[var(--radius-md)] border border-border p-3';
const legendClass = 'px-1 text-sm font-semibold text-app-fg';

/**
 * Build a Checkbox Group: a `<fieldset>` containing a derived-summary "select all" checkbox plus one
 * checkbox per item, composing `checkbox.ts` for every rendered control (see packages/ui/DESIGN.md for the
 * derivation/ownership/tag-collision reasoning):
 *
 * ```ts
 * const group = checkboxGroup({
 *   items: [
 *     { checked: false, label: 'Free', value: 'free' },
 *     { checked: true, label: 'Pro', value: 'pro' },
 *   ],
 *   label: 'Plans',
 *   onChange: (next) => { items = next; },
 *   tag: 'sb-checkbox', // required once the host has bound its own tag; see the file header
 * });
 * host.append(group.element);
 * ```
 */
export function checkboxGroup(options: CheckboxGroupOptions): CheckboxGroupHandle {
  const tag = options.tag ?? resolveTag('checkbox');
  // Caller-invoked, guarded, idempotent; see `defineCheckbox`'s own doc comment and this file's
  // header on tag ownership.
  defineCheckbox(tag);

  let current = options.items;

  const fieldset = document.createElement('fieldset');
  fieldset.className = cn(fieldsetClass, options.class);
  fieldset.disabled = options.disabled === true;
  if (options.testId) fieldset.dataset.testid = options.testId;

  const legend = document.createElement('legend');
  legend.className = legendClass;
  legend.textContent = options.label;
  fieldset.append(legend);

  // Pushing a new `checked`/`indeterminate` onto an already-configured checkbox is a plain
  // `.configuration =` update: `CheckboxElement.configurationIdentity()` makes its state part of its
  // configuration identity, so `FormAssociatedElement`'s setter rebuilds the draft rather than keeping
  // the stale one. Cross-element updates (one checkbox's click updating another's rendered state, this
  // group's whole purpose) therefore happen in place, so no node churns and focus survives with no
  // special handling. `checkbox-group.a11y.test.ts` asserts node identity and focus directly.
  function renderCheckbox(
    existing: CheckboxElement | null,
    config: CheckboxConfiguration
  ): CheckboxElement {
    const el = existing ?? (document.createElement(tag) as CheckboxElement);
    el.configuration = config;
    if (!existing) fieldset.append(el);
    return el;
  }

  let summarySlot: CheckboxElement | null = null;
  const itemSlots = new Map<string, CheckboxElement>();
  const renderedItems = new Map<string, CheckboxGroupItem>();

  function commit(next: readonly CheckboxGroupItem[]): void {
    current = next;
    options.onChange(next);
    render();
  }

  function itemConfiguration(item: CheckboxGroupItem): CheckboxConfiguration {
    return {
      checked: item.checked,
      disabled: options.disabled === true || item.disabled === true,
      label: item.label,
      onChange: (nextChecked) => {
        commit(current.map((i) => (i.value === item.value ? { ...i, checked: nextChecked } : i)));
      },
      ...(item.testId === undefined ? {} : { testId: item.testId }),
      ...(options.name === undefined ? {} : { name: options.name }),
      value: item.value,
      ...(options.variant === undefined ? {} : { variant: options.variant }),
    };
  }

  function render(): void {
    const summary = checkboxGroupSummaryState(current);
    const summaryConfig: CheckboxConfiguration = {
      checked: summary === 'checked',
      disabled: options.disabled === true,
      indeterminate: summary === 'indeterminate',
      label: options.selectAllLabel ?? 'Select all',
      onChange: (nextChecked) => {
        // Toggle-all skips individually disabled items; see the file header.
        commit(current.map((i) => (i.disabled ? i : { ...i, checked: nextChecked })));
      },
      ...(options.testId === undefined ? {} : { testId: `${options.testId}.select-all` }),
      ...(options.variant === undefined ? {} : { variant: options.variant }),
    };
    summarySlot = renderCheckbox(summarySlot, summaryConfig);

    for (const item of current) {
      const slot = itemSlots.get(item.value) ?? null;
      // An item object unchanged since its last render needs no re-configure: `commit`/`update` keep
      // untouched items by identity, so one click renders only that item + the summary.
      if (slot !== null && renderedItems.get(item.value) === item) continue;
      renderedItems.set(item.value, item);
      itemSlots.set(item.value, renderCheckbox(slot, itemConfiguration(item)));
    }
  }
  render();

  return {
    destroy: (): void => {
      fieldset.remove();
    },
    element: fieldset,
    update: (next: readonly CheckboxGroupItem[]): void => {
      // Merge by `value` into the construction-time set: omitted items stay as they were, values
      // unknown at construction are ignored.
      const byValue = new Map(next.map((i) => [i.value, i]));
      current = current.map((i) => byValue.get(i.value) ?? i);
      render();
    },
  };
}
