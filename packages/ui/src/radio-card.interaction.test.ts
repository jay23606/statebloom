// Documented interactions of the radio card, driven with real input in each engine.
import './test-setup.js';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { defineRadioGroup } from '@statebloom/view';
import { radioCardClass, radioGroupCardClass } from './radio-card.js';
import { between, tab } from './tab.test.support.js';

beforeAll(() => defineRadioGroup());
afterEach(() => document.body.replaceChildren());

function mount(dir = 'ltr') {
  const radio = (value: string, attrs = ''): string =>
    `<sb-radio class="${radioCardClass()}" value="${value}" ${attrs}>${value}</sb-radio>`;
  document.body.innerHTML = `<sb-radio-group dir="${dir}" aria-label="Conflict" class="${radioGroupCardClass()}">${radio('server')}${radio('ask')}${radio('local', 'disabled')}</sb-radio-group>`;
  const [server, ask, local] = [...document.querySelectorAll<HTMLElement>('sb-radio')];
  return { server: server!, ask: ask!, local: local! };
}

const checked = (element: HTMLElement): string | null => element.getAttribute('aria-checked');

describe('radio card with real input', () => {
  it('a click selects a card and a disabled card ignores it', async () => {
    const { ask, local } = mount();
    await userEvent.click(ask);
    expect(checked(ask)).toBe('true');
    await userEvent.click(local, { force: true });
    expect(checked(local)).toBe('false');
    expect(checked(ask)).toBe('true');
  });

  it('Space selects, and arrows select and move past the disabled card', async () => {
    const { server, ask } = mount();
    server.focus();
    await userEvent.keyboard(' ');
    expect(checked(server)).toBe('true');
    await userEvent.keyboard('{ArrowDown}');
    expect(checked(ask)).toBe('true');
    expect(document.activeElement).toBe(ask);
    await userEvent.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(server);
    expect(ask.tabIndex).toBe(-1);
  });

  it('swaps Arrow Right in right-to-left', async () => {
    const { server, ask } = mount('rtl');
    ask.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(server);
  });

  it('the group is one tab stop, on the selected card', async () => {
    const { ask } = mount();
    const { after, before } = between(document.querySelector('sb-radio-group')!);
    await userEvent.click(ask);
    before.focus();
    await tab();
    expect(document.activeElement).toBe(ask);
    await tab();
    expect(document.activeElement).toBe(after);
    await tab({ shift: true });
    expect(document.activeElement).toBe(ask);
  });
});
