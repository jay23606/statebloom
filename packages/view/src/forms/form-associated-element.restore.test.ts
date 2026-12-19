/** @vitest-environment jsdom */
// Browser session/history restore and autofill reach a form-associated custom element only through
// `formStateRestoreCallback`. A real-browser history-back check is recorded as PR evidence
// ``; this file is the jsdom half.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { html, type TemplateResult } from 'lit-html';
import { defineElement } from '../define-element.js';
import { FormAssociatedElement, type FormSchemaResult } from './form-associated-element.js';
import { defineRadioGroup, type RadioGroupElement } from '../radio-group.js';

interface NoteDraft {
  note: string;
  tags: Set<string>;
}

class NoteForm extends FormAssociatedElement<{ id: string }, NoteDraft, NoteDraft> {
  protected commitValue(): void {}
  protected createDraft(): NoteDraft {
    return { note: '', tags: new Set(['a']) };
  }
  protected fieldLabel(field: string): string {
    return field;
  }
  protected parseDraft(draft: NoteDraft): FormSchemaResult<NoteDraft> {
    return { data: draft, success: true };
  }
  protected template(): TemplateResult {
    return html`<input name="note" .value=${this.draft.note} />`;
  }
  public get draftNote(): string {
    return this.draft.note;
  }
  public get draftTags(): Set<string> {
    return this.draft.tags;
  }
}
defineElement('zz-restore-note-form', NoteForm);

/** A {@link NoteForm} that submits through its own `<form>` and offers no restorable state, the way a
 * password control does. */
class SecretNoteForm extends NoteForm {
  protected override restorableState(): string | null {
    return null;
  }
  protected override template(): TemplateResult {
    return html`<form @submit=${this.handleSubmit}>
      <input name="note" .value=${this.draft.note} />
    </form>`;
  }
  public edit(note: string): void {
    this.updateDraft({ note });
  }
}
defineElement('zz-restore-secret-note-form', SecretNoteForm);

/** A form over the same draft whose commit value is the note text alone, a string, and one whose
 * commit value is a bigint, so the submit path is exercised with primitive commit values. */
class NoteTextForm extends FormAssociatedElement<{ id: string }, NoteDraft, string> {
  protected commitValue(): void {}
  protected createDraft(): NoteDraft {
    return { note: '', tags: new Set(['a']) };
  }
  protected fieldLabel(field: string): string {
    return field;
  }
  protected parseDraft(draft: NoteDraft): FormSchemaResult<string> {
    return { data: draft.note, success: true };
  }
  protected template(): TemplateResult {
    return html`<form @submit=${this.handleSubmit}>
      <input .value=${this.draft.note} />
    </form>`;
  }
  public get draftNote(): string {
    return this.draft.note;
  }
  public edit(note: string): void {
    this.updateDraft({ note });
  }
}
defineElement('zz-restore-note-text-form', NoteTextForm);

class NoteCountForm extends FormAssociatedElement<{ id: string }, NoteDraft, bigint> {
  protected commitValue(): void {}
  protected createDraft(): NoteDraft {
    return { note: '', tags: new Set(['a']) };
  }
  protected fieldLabel(field: string): string {
    return field;
  }
  protected parseDraft(draft: NoteDraft): FormSchemaResult<bigint> {
    return { data: BigInt(draft.note.length), success: true };
  }
  protected template(): TemplateResult {
    return html`<form @submit=${this.handleSubmit}></form>`;
  }
  public edit(note: string): void {
    this.updateDraft({ note });
  }
}
defineElement('zz-restore-note-count-form', NoteCountForm);

/** A {@link NoteForm} that counts its `serializeFormValue` calls. */
class CountingNoteForm extends NoteForm {
  public serializations = 0;
  protected override serializeFormValue(draft: NoteDraft): string | null {
    this.serializations += 1;
    return super.serializeFormValue(draft);
  }
  public edit(note: string): void {
    this.updateDraft({ note });
  }
}
defineElement('zz-restore-counting-note-form', CountingNoteForm);

/** A {@link CountingNoteForm} that opts out of restorable state and counts `restorableState` calls. */
class UnrestoredNoteForm extends CountingNoteForm {
  public restorableStateCalls = 0;
  protected override restoresFormState(): boolean {
    return false;
  }
  protected override restorableState(draft: NoteDraft, formValue: string | null): string | null {
    this.restorableStateCalls += 1;
    return super.restorableState(draft, formValue);
  }
}
defineElement('zz-restore-unrestored-note-form', UnrestoredNoteForm);

/** Submit `el`'s own `<form>`. `handleSubmit` stores the form value before its first `await`. */
function submitOwnForm(el: HTMLElement): void {
  el.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}

type FormValue = File | FormData | string | null;

/** Record every `setFormValue(value, state)` call of the next element that attaches internals
 * (jsdom's `attachInternals()` has no `setFormValue`, so the base would otherwise use its fallback). */
function recordFormValues(): (readonly [FormValue, FormValue | undefined])[] {
  const calls: (readonly [FormValue, FormValue | undefined])[] = [];
  vi.spyOn(HTMLElement.prototype, 'attachInternals').mockImplementation(function (
    this: HTMLElement
  ) {
    return {
      ariaInvalid: null,
      form: this.closest('form'),
      reportValidity: (): boolean => true,
      setFormValue: (value: FormValue, state?: FormValue): void => {
        calls.push([value, state]);
      },
      setValidity: (): void => {},
    } as unknown as ElementInternals;
  });
  return calls;
}
defineRadioGroup('zrs');

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('formStateRestoreCallback', () => {
  it('FormAssociatedElement applies a restored draft and isDirty follows', () => {
    const el = document.createElement('zz-restore-note-form') as NoteForm;
    document.body.append(el);
    el.configuration = { id: '1' };
    expect(el.isDirty).toBe(false);
    const saved = JSON.stringify({ note: 'typed', tags: ['x'] });
    el.formStateRestoreCallback(saved, 'restore');
    expect(el.draftNote).toBe('typed');
    expect(el.draftTags).toEqual(new Set(['a'])); // a Set does not survive JSON: kept as is
    expect(el.isDirty).toBe(true);
    expect(el.querySelector('input')?.value).toBe('typed');
  });

  it('FormAssociatedElement applies a state restored before configuration is set', () => {
    const el = document.createElement('zz-restore-note-form') as NoteForm;
    document.body.append(el);
    el.formStateRestoreCallback(JSON.stringify({ note: 'early' }), 'restore');
    el.configuration = { id: '1' };
    expect(el.draftNote).toBe('early');
    expect(el.isDirty).toBe(true);
  });

  it('FormAssociatedElement ignores state that is not a serialised draft', () => {
    const el = document.createElement('zz-restore-note-form') as NoteForm;
    document.body.append(el);
    el.configuration = { id: '1' };
    el.formStateRestoreCallback('not json', 'restore');
    el.formStateRestoreCallback(null, 'restore');
    el.formStateRestoreCallback(new FormData(), 'restore');
    expect(el.draftNote).toBe('');
    expect(el.isDirty).toBe(false);
  });

  it('RadioGroupElement restores the selection', () => {
    const el = document.createElement('zrs-radio-group') as RadioGroupElement;
    el.innerHTML = '<zrs-radio value="a">A</zrs-radio><zrs-radio value="b">B</zrs-radio>';
    document.body.append(el);
    expect(el.value).toBe('');
    el.formStateRestoreCallback('b', 'restore');
    expect(el.value).toBe('b');
    el.formStateRestoreCallback(null, 'restore');
    expect(el.value).toBe('');
  });
});

describe('setFormValue restorable state', () => {
  it('FormAssociatedElement stores the serialised draft as restorable state by default', () => {
    const calls = recordFormValues();
    const el = document.createElement('zz-restore-note-form') as NoteForm;
    document.body.append(el);
    el.configuration = { id: '1' };
    const saved = JSON.stringify({ note: '', tags: ['a'] });
    expect(calls.at(-1)).toEqual([saved, saved]);
  });

  it('FormAssociatedElement serialises the draft once per edit for both value and state', () => {
    const calls = recordFormValues();
    const el = document.createElement('zz-restore-counting-note-form') as CountingNoteForm;
    document.body.append(el);
    el.configuration = { id: '1' };
    el.serializations = 0;

    el.edit('typed');

    expect(el.serializations).toBe(1);
    const saved = JSON.stringify({ note: 'typed', tags: ['a'] });
    expect(calls.at(-1)).toEqual([saved, saved]);
  });

  it('a form whose restoresFormState() is false stores no state and ignores one handed back', () => {
    const calls = recordFormValues();
    const el = document.createElement('zz-restore-unrestored-note-form') as UnrestoredNoteForm;
    document.body.append(el);
    el.configuration = { id: '1' };
    el.edit('typed');

    expect(calls.at(-1)).toEqual([JSON.stringify({ note: 'typed', tags: ['a'] }), null]);
    expect(el.restorableStateCalls).toBe(0);

    el.formStateRestoreCallback(JSON.stringify({ note: 'restored' }), 'restore');
    expect(el.draftNote).toBe('typed');
  });

  it('FormAssociatedElement passes restorableState as state while the submission value is kept', async () => {
    const calls = recordFormValues();
    const el = document.createElement('zz-restore-secret-note-form') as SecretNoteForm;
    document.body.append(el);
    el.configuration = { id: '1' };
    el.edit('hunter2');
    expect(calls.at(-1)).toEqual([JSON.stringify({ note: 'hunter2', tags: ['a'] }), null]);

    el.querySelector('form')!.dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true })
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(calls.at(-1)).toEqual([JSON.stringify({ note: 'hunter2', tags: ['a'] }), null]);
    expect(calls.every(([, state]) => state === null)).toBe(true);
  });
});

describe('handleSubmit with a primitive commit value', () => {
  it('submits a string commit value as the raw string, never JSON-quoted', () => {
    const calls = recordFormValues();
    const el = document.createElement('zz-restore-note-text-form') as NoteTextForm;
    document.body.append(el);
    el.configuration = { id: '1' };
    el.edit('say "hi"');

    submitOwnForm(el);

    expect(el.serializedFormValue).toBe('say "hi"');
    expect(calls.at(-1)?.[0]).toBe('say "hi"');
  });

  it('submits a bigint commit value as its decimal string', () => {
    const calls = recordFormValues();
    const el = document.createElement('zz-restore-note-count-form') as NoteCountForm;
    document.body.append(el);
    el.configuration = { id: '1' };
    el.edit('four');

    submitOwnForm(el);

    expect(calls.at(-1)?.[0]).toBe('4');
  });

  it('keeps the serialised draft as the restorable state, which a fresh element restores', () => {
    const calls = recordFormValues();
    const el = document.createElement('zz-restore-note-text-form') as NoteTextForm;
    document.body.append(el);
    el.configuration = { id: '1' };
    el.edit('typed');

    submitOwnForm(el);

    const state = calls.at(-1)?.[1];
    // The same shape the previous version stored, so a state saved before the upgrade restores too.
    expect(state).toBe(JSON.stringify({ note: 'typed', tags: ['a'] }));
    const restored = document.createElement('zz-restore-note-text-form') as NoteTextForm;
    document.body.append(restored);
    restored.configuration = { id: '2' };
    restored.formStateRestoreCallback(state as string, 'restore');
    expect(restored.draftNote).toBe('typed');
  });
});
