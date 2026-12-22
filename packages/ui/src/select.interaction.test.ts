// Documented interactions of the select, driven with real input in each engine.
import './test-setup.js';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { defineSelect } from '@statebloom/view/overlays';
import { between } from './tab.test.support.js';

beforeAll(() => defineSelect());
afterEach(() => document.body.replaceChildren());

function mount(multiple = false) {
  const item = (value: string, label: string, attrs = ''): string =>
    `<sb-select-item value="${value}" ${attrs}>${label}</sb-select-item>`;
  document.body.innerHTML = `<sb-select ${multiple ? 'multiple' : ''}>
    <sb-select-trigger aria-label="Country">Choose</sb-select-trigger>
    <sb-select-content aria-label="Country">${item('de', 'Germany')}${item('fr', 'France')}${item('es', 'Spain', 'disabled')}${item('pt', 'Portugal')}</sb-select-content>
  </sb-select><button type="button">outside</button>`;
  const root = document.querySelector('sb-select')! as HTMLElement & {
    value: string | null;
    values: readonly string[];
  };
  const trigger = document.querySelector<HTMLElement>('sb-select-trigger')!;
  const option = (value: string): HTMLElement =>
    document.querySelector<HTMLElement>(`sb-select-item[value="${value}"]`)!;
  return { root, trigger, option };
}

const isOpen = (trigger: HTMLElement): boolean => trigger.getAttribute('aria-expanded') === 'true';
const waitOpen = (trigger: HTMLElement, open: boolean): Promise<void> =>
  vi.waitFor(() => expect(isOpen(trigger)).toBe(open));

// The pointer stays where the last test left it, and a list that opens under it highlights the option
// there; over the trigger, which the list never covers, it cannot take the highlight from the keys.
async function openWithKeyboard(trigger: HTMLElement): Promise<void> {
  await userEvent.hover(trigger);
  trigger.focus();
  await userEvent.keyboard('{Enter}');
  await waitOpen(trigger, true);
}

describe('select with real input', () => {
  it('a click opens the list and a click on an option chooses it', async () => {
    const { root, trigger, option } = mount();
    await userEvent.click(trigger);
    await waitOpen(trigger, true);
    await userEvent.click(option('fr'));
    await waitOpen(trigger, false);
    expect(root.value).toBe('fr');
  });

  it('arrows reach the disabled option, which Enter does not choose', async () => {
    const { root, trigger, option } = mount();
    await openWithKeyboard(trigger);
    await userEvent.keyboard('{End}{ArrowUp}{Enter}');
    expect(trigger.getAttribute('aria-activedescendant')).toBe(option('es').id);
    expect(isOpen(trigger)).toBe(true);
    expect(root.value).toBe('');
    await userEvent.keyboard('{ArrowUp}{Enter}');
    await waitOpen(trigger, false);
    expect(root.value).toBe('fr');
  });

  it('Escape closes without choosing', async () => {
    const { root, trigger } = mount();
    await openWithKeyboard(trigger);
    await userEvent.keyboard('{ArrowDown}{Escape}');
    await waitOpen(trigger, false);
    expect(root.value).toBe('');
    expect(document.activeElement).toBe(trigger);
  });

  it('typing on the closed select chooses the option', async () => {
    const { root, trigger } = mount();
    trigger.focus();
    await userEvent.keyboard('p');
    await vi.waitFor(() => expect(root.value).toBe('pt'));
    expect(isOpen(trigger)).toBe(false);
  });

  it('a multiple select toggles options and stays open', async () => {
    const { root, trigger, option } = mount(true);
    await userEvent.click(trigger);
    await waitOpen(trigger, true);
    await userEvent.click(option('de'));
    await userEvent.click(option('pt'));
    expect(root.values).toEqual(['de', 'pt']);
    expect(isOpen(trigger)).toBe(true);
  });

  it('a press outside closes the list', async () => {
    const { trigger } = mount();
    await userEvent.click(trigger);
    await waitOpen(trigger, true);
    await userEvent.click(document.querySelector('button')!, { force: true });
    await waitOpen(trigger, false);
  });

  it.each(['{ArrowDown}', '{ArrowUp}'])('%s opens the closed list', async (key) => {
    const { trigger } = mount();
    trigger.focus();
    await userEvent.keyboard(key);
    await waitOpen(trigger, true);
  });

  it.each([
    ['{PageDown}', 'o10'],
    ['{PageDown}{PageDown}', 'o14'],
    ['{End}{PageUp}', 'o4'],
    ['{End}{PageUp}{PageUp}', 'o0'],
    ['{End}{Home}', 'o0'],
  ])('%s moves the highlight, stopping at the ends', async (keys, expected) => {
    const options = Array.from(
      { length: 15 },
      (_, i) => `<sb-select-item value="o${i}">Option ${i}</sb-select-item>`
    ).join('');
    document.body.innerHTML = `<sb-select><sb-select-trigger aria-label="Number">Choose</sb-select-trigger><sb-select-content aria-label="Number">${options}</sb-select-content></sb-select>`;
    const root = document.querySelector('sb-select') as HTMLElement & {
      value: string;
    };
    const trigger = document.querySelector<HTMLElement>('sb-select-trigger')!;
    await openWithKeyboard(trigger);
    await userEvent.keyboard(`${keys}{Enter}`);
    await waitOpen(trigger, false);
    expect(root.value).toBe(expected);
  });

  it('Alt+Arrow Up chooses the highlighted option and closes', async () => {
    const { root, trigger } = mount();
    await openWithKeyboard(trigger);
    await userEvent.keyboard('{End}{Alt>}{ArrowUp}{/Alt}');
    await waitOpen(trigger, false);
    expect(root.value).toBe('pt');
  });

  it('Tab chooses the highlighted option, closes and moves on', async () => {
    const { root, trigger } = mount();
    const { after } = between(document.querySelector('sb-select')!);
    await openWithKeyboard(trigger);
    await userEvent.keyboard('{End}');
    await userEvent.tab();
    await waitOpen(trigger, false);
    expect(root.value).toBe('pt');
    expect(document.activeElement).toBe(after);
  });

  it('Tab only closes a multiple select', async () => {
    const { root, trigger } = mount(true);
    const { after } = between(document.querySelector('sb-select')!);
    await openWithKeyboard(trigger);
    await userEvent.keyboard('{End}');
    await userEvent.tab();
    await waitOpen(trigger, false);
    expect(root.values).toEqual([]);
    expect(document.activeElement).toBe(after);
  });
});
