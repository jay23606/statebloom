// Documented interactions of the tabs, driven with real input in each engine.
import './test-setup.js';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { defineTabs, type TabsElement } from './tabs.js';

beforeAll(() => defineTabs());
afterEach(() => document.body.replaceChildren());

function mount(orientation: 'horizontal' | 'vertical' = 'horizontal') {
  const onChange = vi.fn();
  const element = document.createElement('sb-tabs') as TabsElement;
  document.body.append(element);
  const show = (selected: string): void => {
    element.configuration = {
      ariaLabel: 'Sections',
      orientation,
      selected,
      onChange: (value) => {
        onChange(value);
        show(value);
      },
      tabs: [
        { content: 'One', value: 'one' },
        { content: 'Two', value: 'two' },
        { content: 'Three', value: 'three', disabled: true },
      ],
    };
  };
  show('one');
  const tabs = [...element.querySelectorAll<HTMLElement>('[role="tab"]')];
  return { one: tabs[0]!, two: tabs[1]!, onChange };
}

describe('tabs with real input', () => {
  it('a click selects a tab', async () => {
    const { two, onChange } = mount();
    await userEvent.click(two);
    expect(onChange).toHaveBeenLastCalledWith('two');
    expect(two.getAttribute('aria-selected')).toBe('true');
  });

  it('arrows and Home and End select and focus, wrapping past the disabled tab', async () => {
    const { one, two } = mount();
    one.focus();
    for (const [key, target] of [
      ['{ArrowRight}', two],
      ['{ArrowRight}', one],
      ['{ArrowLeft}', two],
      ['{Home}', one],
      ['{End}', two],
    ] as const) {
      await userEvent.keyboard(key);
      expect(document.activeElement).toBe(target);
      expect(target.getAttribute('aria-selected')).toBe('true');
    }
  });

  it('a vertical strip takes Arrow Down and Arrow Up', async () => {
    const { one, two } = mount('vertical');
    one.focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(two);
    await userEvent.keyboard('{ArrowUp}');
    expect(document.activeElement).toBe(one);
  });
});
