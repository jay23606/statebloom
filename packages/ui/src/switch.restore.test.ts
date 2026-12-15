/** @vitest-environment jsdom */
// History/session restore hands a form-associated element back the string its `setFormValue`
// stored: the configured value when checked, `null` when not.
import './test-setup.js';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { SwitchElement } from './switch.js';

beforeAll(() => {
  if (!customElements.get('sb-switch')) customElements.define('sb-switch', SwitchElement);
});
afterEach(() => document.body.replaceChildren());

function mount(checked: boolean): SwitchElement {
  const el = document.createElement('sb-switch') as SwitchElement;
  document.body.append(el);
  el.configuration = { checked, label: 'Label', onChange: () => {} };
  return el;
}
const control = (el: HTMLElement): HTMLElement =>
  el.querySelector<HTMLElement>('[role="switch"]') as HTMLElement;

describe('SwitchElement formStateRestoreCallback', () => {
  it('restores checked from the stored value and isDirty follows', () => {
    const el = mount(false);
    el.formStateRestoreCallback('on', 'restore');
    expect(control(el).getAttribute('aria-checked')).toBe('true');
    expect(el.serializedFormValue).toBe('on');
    expect(el.isDirty).toBe(true);
  });

  it('restores unchecked from a null state', () => {
    const el = mount(true);
    el.formStateRestoreCallback(null, 'restore');
    expect(control(el).getAttribute('aria-checked')).toBe('false');
    expect(el.serializedFormValue).toBeNull();
    expect(el.isDirty).toBe(true);
  });

  it('keeps a state restored before the configuration is set', () => {
    const el = document.createElement('sb-switch') as SwitchElement;
    document.body.append(el);
    el.formStateRestoreCallback('on', 'restore');
    el.configuration = { checked: false, label: 'Label', onChange: () => {} };
    expect(control(el).getAttribute('aria-checked')).toBe('true');
    expect(el.isDirty).toBe(true);
  });
});
