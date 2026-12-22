// Documented interactions of the textarea, driven with real input in each engine.
import './test-setup.js';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { defineTextarea, type TextareaElement } from './textarea.js';

beforeAll(() => defineTextarea());
afterEach(() => document.body.replaceChildren());

describe('textarea with real input', () => {
  it('a label click focuses it, Enter starts a new line and the form gets the text', async () => {
    const onInput = vi.fn();
    const form = document.createElement('form');
    const element = document.createElement('sb-textarea') as TextareaElement;
    element.configuration = { label: 'Notes', name: 'notes', onInput };
    form.append(element);
    document.body.append(form);
    const control = element.querySelector('textarea')!;
    await userEvent.click(element.querySelector('label')!);
    expect(document.activeElement).toBe(control);
    await userEvent.keyboard('a{Enter}b');
    expect(control.value).toBe('a\nb');
    expect(onInput).toHaveBeenLastCalledWith('a\nb');
    expect(new FormData(form).get('notes')).toBe('a\nb');
  });
});
