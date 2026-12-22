// Ids the author puts on the parts of a select are kept, and the ARIA references follow them.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { defineSelect, type SelectElement } from './select.js';

beforeAll(() => {
  defineSelect();
});

afterEach(() => {
  document.body.replaceChildren();
});

function press(target: Element, key: string): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key }));
}

interface Mounted {
  readonly el: SelectElement;
  readonly options: HTMLElement[];
  readonly trigger: HTMLElement;
}

function mount(markup: string): Mounted {
  document.body.innerHTML = markup;
  return parts(document.querySelector<SelectElement>('sb-select')!);
}

function parts(el: SelectElement): Mounted {
  return {
    el,
    options: [...el.querySelectorAll<HTMLElement>('sb-select-item')],
    trigger: el.querySelector<HTMLElement>('sb-select-trigger')!,
  };
}

const referenced = (el: Element, attribute: string): Element | null =>
  document.getElementById(el.getAttribute(attribute) ?? '');

const AUTHORED = `<sb-select>
  <sb-select-trigger id="country">Choose</sb-select-trigger>
  <sb-select-content id="country-list">
    <sb-select-item id="country-de" value="de">Germany</sb-select-item>
    <sb-select-item value="pt">Portugal</sb-select-item>
  </sb-select-content>
</sb-select>`;

describe('authored ids', () => {
  it('survive, and the ARIA references point at them', () => {
    const { el, options, trigger } = mount(AUTHORED);
    const content = el.querySelector('sb-select-content')!;
    expect([trigger.id, content.id, options[0]!.id]).toEqual([
      'country',
      'country-list',
      'country-de',
    ]);
    expect(referenced(trigger, 'aria-controls')).toBe(content);
    press(trigger, 'ArrowDown');
    expect(referenced(trigger, 'aria-activedescendant')).toBe(options[0]);
    press(trigger, 'ArrowDown');
    expect(referenced(trigger, 'aria-activedescendant')).toBe(options[1]);
  });

  it('survive a move within the document', () => {
    const { el, options, trigger } = mount(AUTHORED);
    const section = document.createElement('section');
    document.body.append(section);
    section.append(el);
    expect(trigger.id).toBe('country');
    expect(referenced(trigger, 'aria-controls')).toBe(el.querySelector('sb-select-content'));
    press(trigger, 'ArrowDown');
    expect(referenced(trigger, 'aria-activedescendant')).toBe(options[0]);
  });

  it('are not claimed by a clone of a select with generated ids', () => {
    const { el } = mount(
      '<sb-select><sb-select-trigger>Choose</sb-select-trigger><sb-select-content><sb-select-item value="a">A</sb-select-item></sb-select-content></sb-select>'
    );
    const clone = parts(el.cloneNode(true) as SelectElement);
    document.body.append(clone.el);
    const ids = [...document.querySelectorAll('[id]')].map((node) => node.id);
    expect(new Set(ids).size).toBe(ids.length);
    press(clone.trigger, 'ArrowDown');
    expect(referenced(clone.trigger, 'aria-activedescendant')).toBe(clone.options[0]);
  });
});
