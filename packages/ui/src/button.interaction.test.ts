// Documented interactions of the button, driven with real input in each engine.
import './test-setup.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from '@statebloom/view/view';
import { button, type ButtonOptions } from './button.js';

afterEach(() => document.body.replaceChildren());

function mount(options: ButtonOptions = {}): { clicked: () => number; element: HTMLButtonElement } {
  const click = vi.fn();
  const host = document.createElement('div');
  document.body.append(host);
  render(button({ ...options, on: { click } }, 'Save'), host);
  return { element: host.querySelector('button')!, clicked: () => click.mock.calls.length };
}

describe('button with real input', () => {
  it('a click, Enter and Space each activate it once', async () => {
    const { element, clicked } = mount();
    await userEvent.click(element);
    expect(clicked()).toBe(1);
    element.focus();
    await userEvent.keyboard('{Enter}');
    expect(clicked()).toBe(2);
    await userEvent.keyboard(' ');
    expect(clicked()).toBe(3);
  });

  it.each(['disabled', 'loading'] as const)('a %s button ignores the pointer', async (state) => {
    const { element, clicked } = mount({ [state]: true });
    await userEvent.click(element, { force: true });
    expect(clicked()).toBe(0);
  });
});
