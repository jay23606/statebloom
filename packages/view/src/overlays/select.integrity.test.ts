/** @vitest-environment jsdom */
// Select value/option-set integrity and per-highlight write counts.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { defineSelect, SelectElement } from './select.js';

beforeAll(() => defineSelect('zz'));
afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function mount(value: string | null, n = 3) {
  const el = document.createElement('zz-select') as SelectElement;
  if (value !== null) el.setAttribute('value', value);
  el.setAttribute('name', 'state');
  const trigger = document.createElement('zz-select-trigger');
  trigger.textContent = 'Choose…';
  const content = document.createElement('zz-select-content');
  const labels =
    n === 3
      ? [
          ['a', 'Alpha'],
          ['b', 'Beta'],
          ['c', 'Gamma'],
        ]
      : Array.from({ length: n }, (_, i) => [`v${i}`, `Option ${i}`]);
  for (const [v, l] of labels) {
    const i = document.createElement('zz-select-item');
    i.setAttribute('value', v!);
    i.textContent = l!;
    content.append(i);
  }
  el.append(trigger, content);
  document.body.append(el);
  return { el, trigger, content };
}

const tick = (): Promise<void> => Promise.resolve();

describe('Select value integrity', () => {
  it('removing the selected item leaves formValue and the trigger label in agreement', async () => {
    const { el, trigger, content } = mount('b');
    expect(trigger.textContent).toBe('Beta');
    content.querySelector('[value="b"]')!.remove();
    await tick();
    expect(trigger.textContent).toBe('Choose…');
    expect(el.formValue).toBeNull();
    expect(el.value).toBe('');
  });

  it('an item moved (re-inserted) in the same task keeps its selection', async () => {
    const { el, trigger, content } = mount('b');
    const item = content.querySelector('[value="b"]')!;
    content.prepend(item);
    await tick();
    expect(el.value).toBe('b');
    expect(trigger.textContent).toBe('Beta');
  });

  it('move + el.value = "" shows the authored placeholder and stays empty', () => {
    const { el, trigger } = mount('b');
    expect(trigger.textContent).toBe('Beta');
    el.value = '';
    expect(trigger.textContent).toBe('Choose…');
    el.value = 'b';
    const holder = document.createElement('div');
    document.body.append(holder);
    holder.append(el);
    el.value = '';
    expect(trigger.textContent).toBe('Choose…');
    expect(el.value).toBe('');
  });

  it('clearing then moving the element does not resurrect the value attribute', () => {
    const { el } = mount('b');
    el.value = '';
    const holder = document.createElement('div');
    document.body.append(holder);
    holder.append(el);
    expect(el.value).toBe('');
  });

  it('changing an item value attribute updates id and aria-selected in the same tick', () => {
    const { el, content } = mount('b');
    const item = content.querySelector<HTMLElement>('[value="b"]')!;
    const oldId = item.id;
    expect(item.getAttribute('aria-selected')).toBe('true');
    item.setAttribute('value', 'zzz');
    expect(el.value).toBe('b');
    expect(item.getAttribute('aria-selected')).toBe('false');
    expect(item.id).not.toBe(oldId);
    item.setAttribute('value', 'b');
    expect(item.getAttribute('aria-selected')).toBe('true');
    expect(item.id).toBe(oldId);
  });
});

describe('Select per-highlight work', () => {
  it('one highlight move on N=300 writes aria-selected / data-highlighted on <= 2 rows', () => {
    const { trigger } = mount(null, 300);
    trigger.click();
    const setAttr = vi.spyOn(Element.prototype, 'setAttribute');
    const toggle = vi.spyOn(Element.prototype, 'toggleAttribute');
    trigger.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowDown' }));
    const ariaSelectedWrites = setAttr.mock.calls.filter(([n]) => n === 'aria-selected').length;
    expect(ariaSelectedWrites).toBeLessThanOrEqual(2);
    expect(toggle.mock.calls.length).toBeLessThanOrEqual(2);
  });

  it('the trigger textContent is not rewritten when the label is unchanged', () => {
    const { trigger } = mount(null, 30);
    trigger.click();
    const textWrites = vi.spyOn(Node.prototype, 'textContent', 'set');
    trigger.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowDown' }));
    expect(textWrites).not.toHaveBeenCalled();
  });
});
