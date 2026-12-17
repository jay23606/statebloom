/** @vitest-environment jsdom */
// ADR-0006 §2 (adrs/0006-reactive-controller-protocol-scoped-registry.md, G4):
// `defineFormElement` delegates to `@statebloom/view`'s shared `defineElement` registration authority.
// This covers the one behavior visible at `defineFormElement`'s call sites: a collision (a different
// constructor already holding the tag) throws in dev/test (warns in production) instead of silently
// no-op'ing.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { html } from 'lit-html';
import {
  defineFormElement,
  FormAssociatedElement,
  type FormSchemaResult,
} from './form-associated-element.js';

let tagSeq = 0;
const freshName = (): `${string}-${string}` => `sb-form-associated-test-${tagSeq++}`;

describe('defineFormElement', () => {
  it('registers a not-yet-defined tag and does not warn', () => {
    const name = freshName();
    class FirstCtor extends HTMLElement {}
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    defineFormElement(name, FirstCtor);

    expect(customElements.get(name)).toBe(FirstCtor);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('re-registering the same constructor under the same tag stays a silent no-op', () => {
    const name = freshName();
    class SameCtor extends HTMLElement {}
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    defineFormElement(name, SameCtor);
    defineFormElement(name, SameCtor);

    expect(customElements.get(name)).toBe(SameCtor);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  // `defineFormElement` delegates its collision behavior straight to `defineElement`'s shared default
  // (dev/test throw, prod warn); `define-element.test.ts` has the full default-posture coverage. This
  // checks the delegation holds through the form-named alias.
  it('throws by default (dev/test) when a different constructor already holds the tag', () => {
    const name = freshName();
    class FirstCtor extends HTMLElement {}
    class SecondCtor extends HTMLElement {}

    defineFormElement(name, FirstCtor);
    expect(() => defineFormElement(name, SecondCtor)).toThrow(name);

    expect(customElements.get(name)).toBe(FirstCtor); // first registration wins
  });
});

// isDirty / data-dirty state exposure. A minimal concrete subclass, not one of the production forms,
// so this suite stays independent of their fixtures.
interface DirtyProbeConfiguration {
  initialName: string;
}

interface DirtyProbeDraft {
  name: string;
}

class DirtyProbeFormElement extends FormAssociatedElement<
  DirtyProbeConfiguration,
  DirtyProbeDraft,
  DirtyProbeDraft
> {
  protected commitValue(): void {}

  protected createDraft(configuration: DirtyProbeConfiguration): DirtyProbeDraft {
    return { name: configuration.initialName };
  }

  protected fieldLabel(field: string): string {
    return field;
  }

  protected parseDraft(draft: DirtyProbeDraft): FormSchemaResult<DirtyProbeDraft> {
    return { data: draft, success: true };
  }

  protected template() {
    return html`<div></div>`;
  }

  // Test-only public wrappers: `updateDraft`/`setDraft` are `protected` on the base class (a real
  // subclass calls them from its own template event handlers, never from outside), so this probe
  // exposes them for the test to drive directly.
  public testSetDraft(value: DirtyProbeDraft): void {
    this.setDraft(value);
  }

  public testUpdateDraft(patch: Partial<DirtyProbeDraft>): void {
    this.updateDraft(patch);
  }

  public testRebaseDraft(baseline: DirtyProbeDraft, draft: DirtyProbeDraft): void {
    this.rebaseDraft(baseline, draft);
  }
}

defineFormElement('sb-dirty-probe-form', DirtyProbeFormElement);

function renderDirtyProbe(): DirtyProbeFormElement {
  const element = document.createElement('sb-dirty-probe-form') as DirtyProbeFormElement;
  document.body.append(element);
  element.configuration = { initialName: 'Ada' };
  return element;
}

describe('FormAssociatedElement — isDirty / data-dirty', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('is clean immediately after configuration is set: isDirty false, no data-dirty', () => {
    const element = renderDirtyProbe();

    expect(element.isDirty).toBe(false);
    expect(element.hasAttribute('data-dirty')).toBe(false);
  });

  it('becomes dirty after updateDraft changes the draft away from the initial value', () => {
    const element = renderDirtyProbe();

    element.testUpdateDraft({ name: 'Grace' });

    expect(element.isDirty).toBe(true);
    expect(element.hasAttribute('data-dirty')).toBe(true);
    expect(element.getAttribute('data-dirty')).toBe('');
  });

  it('resetDraft() restores the initial draft, clearing isDirty and data-dirty', () => {
    const element = renderDirtyProbe();
    element.testUpdateDraft({ name: 'Grace' });
    expect(element.isDirty).toBe(true);

    element.resetDraft();

    expect(element.isDirty).toBe(false);
    expect(element.hasAttribute('data-dirty')).toBe(false);
  });

  it('setDraft back to the exact initial value clears isDirty (real comparison, not a has-mutated flag)', () => {
    const element = renderDirtyProbe();
    element.testUpdateDraft({ name: 'Grace' });
    expect(element.isDirty).toBe(true);

    element.testSetDraft({ name: 'Ada' });

    expect(element.isDirty).toBe(false);
    expect(element.hasAttribute('data-dirty')).toBe(false);
  });

  it('compares once per draft change, not at every render', () => {
    const element = renderDirtyProbe();
    let reads = 0;
    const draft = {
      get name(): string {
        reads += 1;
        return 'Grace';
      },
    };
    element.testSetDraft(draft);
    const afterChange = reads;

    element.readOnly = true;
    element.readOnly = false;
    element.readOnly = true;

    expect(element.isDirty).toBe(true);
    expect(reads).toBe(afterChange);
  });

  it('rebaseDraft replaces the pristine baseline: dirty is measured and reset restores against it', () => {
    const element = renderDirtyProbe();
    element.testUpdateDraft({ name: 'Grace' });

    element.testRebaseDraft({ name: 'Hopper' }, { name: 'Grace' });
    expect(element.isDirty).toBe(true);
    element.resetDraft();
    expect(element.isDirty).toBe(false);

    element.testRebaseDraft({ name: 'Hopper' }, { name: 'Hopper' });
    expect(element.isDirty).toBe(false);
  });
});

// The baseline is a `structuredClone`, so `isDirty` must compare what that clone preserves. A
// `JSON.stringify` comparison would serialise Map/Set fields to `{}` (edits would never make the form
// dirty) and throw on a bigint field from the `configuration` setter and every render.
type ValueDraft = Record<string, unknown>;

class ValueProbeFormElement extends FormAssociatedElement<ValueDraft, ValueDraft, ValueDraft> {
  protected commitValue(): void {}

  protected createDraft(configuration: ValueDraft): ValueDraft {
    return { ...configuration };
  }

  protected fieldLabel(field: string): string {
    return field;
  }

  protected parseDraft(draft: ValueDraft): FormSchemaResult<ValueDraft> {
    return { data: draft, success: true };
  }

  protected template() {
    return html`<div></div>`;
  }

  public testUpdateDraft(patch: ValueDraft): void {
    this.updateDraft(patch);
  }
}

defineFormElement('sb-value-probe-form', ValueProbeFormElement);

function renderValueProbe(configuration: ValueDraft): ValueProbeFormElement {
  const element = document.createElement('sb-value-probe-form') as ValueProbeFormElement;
  document.body.append(element);
  element.configuration = configuration;
  return element;
}

describe('FormAssociatedElement — isDirty for structured-clone drafts', () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it('an edit to a Set-valued field marks the form dirty', () => {
    const element = renderValueProbe({ name: 'Ada', tags: new Set(['a']) });
    expect(element.isDirty).toBe(false);

    element.testUpdateDraft({ tags: new Set(['a', 'b']) });

    expect(element.isDirty).toBe(true);
    expect(element.hasAttribute('data-dirty')).toBe(true);
    element.testUpdateDraft({ tags: new Set(['a']) });
    expect(element.isDirty).toBe(false);
  });

  it('an edit to a Map-valued field marks the form dirty', () => {
    const element = renderValueProbe({ rows: new Map([['r1', { done: false }]]) });
    expect(element.isDirty).toBe(false);

    element.testUpdateDraft({ rows: new Map([['r1', { done: true }]]) });

    expect(element.isDirty).toBe(true);
  });

  it('a bigint-valued draft configures, renders, and tracks dirty without throwing', () => {
    let element: ValueProbeFormElement | undefined;
    expect(() => {
      element = renderValueProbe({ quota: 5n });
    }).not.toThrow();
    expect(element!.isDirty).toBe(false);
    expect(element!.serializedFormValue).toBe('{"quota":"5"}');

    element!.testUpdateDraft({ quota: 6n });

    expect(element!.isDirty).toBe(true);
  });

  it('a plain JSON draft reports isDirty', () => {
    const element = renderValueProbe({ items: [{ label: 'one' }], name: 'Ada', size: 3 });
    expect(element.isDirty).toBe(false);

    element.testUpdateDraft({ items: [{ label: 'one' }] });
    expect(element.isDirty).toBe(false);
    element.testUpdateDraft({ items: [{ label: 'two' }] });
    expect(element.isDirty).toBe(true);
    element.testUpdateDraft({ items: [{ label: 'one' }], size: 4 });
    expect(element.isDirty).toBe(true);
    element.testUpdateDraft({ items: [{ label: 'one' }, { label: 'two' }], size: 3 });
    expect(element.isDirty).toBe(true);
    element.testUpdateDraft({ items: [{ label: 'one' }] });
    expect(element.isDirty).toBe(false);
    // JSON omits `undefined` members, so an added-then-unset key stays clean.
    element.testUpdateDraft({ extra: undefined });
    expect(element.isDirty).toBe(false);
  });

  it('Set elements and Map values that are objects compare by content, not identity', () => {
    const element = renderValueProbe({
      due: new Date('2026-11-14T00:00:00Z'),
      people: new Set([{ id: 'ada' }]),
    });
    expect(element.isDirty).toBe(false);

    element.testUpdateDraft({ due: new Date('2026-11-15T00:00:00Z') });
    expect(element.isDirty).toBe(true);
  });

  it('reading isDirty serialises nothing', () => {
    const element = renderValueProbe({ name: 'Ada', tags: ['a', 'b'] });
    element.testUpdateDraft({ name: 'Grace' });
    const stringify = vi.spyOn(JSON, 'stringify');

    expect(element.isDirty).toBe(true);

    expect(stringify).not.toHaveBeenCalled();
  });
});

// `resetDraft()` and a configuration rebuild replace the draft, so they must call the same
// `draftChanged` hook as `updateDraft`/`setDraft`; a subclass mirroring its draft outward would
// otherwise miss every reset.
describe('draftChanged on every draft replacement', () => {
  interface Config {
    name: string;
  }
  interface Draft {
    name: string;
  }
  class MirrorProbe extends FormAssociatedElement<Config, Draft, Draft> {
    public seen: Array<{ dirty: boolean; draft: Draft }> = [];
    protected commitValue(): void {}
    protected override configurationIdentity(configuration: Config): unknown {
      return configuration.name; // a new name is a new entity: the draft is rebuilt
    }
    protected createDraft(configuration: Config): Draft {
      return { name: configuration.name };
    }
    protected fieldLabel(field: string): string {
      return field;
    }
    protected parseDraft(draft: Draft): FormSchemaResult<Draft> {
      return { data: draft, success: true };
    }
    protected template() {
      return html`<div></div>`;
    }
    protected override draftChanged(draft: Draft): void {
      // `isDirty` is read here, as `TaskEditFormElement.draftChanged` does: the baseline is set first.
      this.seen.push({ dirty: this.isDirty, draft: { ...draft } });
    }
    public type(patch: Partial<Draft>): void {
      this.updateDraft(patch);
    }
  }
  const tag = freshName();
  defineFormElement(tag, MirrorProbe);
  const make = (): MirrorProbe => {
    const el = document.createElement(tag) as MirrorProbe;
    document.body.append(el);
    el.configuration = { name: 'Ada' };
    return el;
  };
  afterEach(() => document.body.replaceChildren());

  it('resetDraft and a configuration rebuild both notify draftChanged, after the baseline', () => {
    const el = make();
    el.type({ name: 'Bob' });
    el.seen.length = 0;
    el.resetDraft();
    expect(el.seen).toEqual([{ dirty: false, draft: { name: 'Ada' } }]);

    el.seen.length = 0;
    el.configuration = { name: 'Zed' };
    expect(el.seen).toEqual([{ dirty: false, draft: { name: 'Zed' } }]);
  });
});
