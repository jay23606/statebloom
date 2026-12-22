// Documented interactions of the command palette, driven with real input in each engine.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { defineCommand, type CommandElement } from './command-element.js';

beforeAll(() => defineCommand());
afterEach(() => document.body.replaceChildren());

function mount() {
  const run = vi.fn();
  const element = document.createElement('sb-command') as CommandElement;
  element.configuration = {
    label: 'Commands',
    placeholder: 'Type a command',
    emptyLabel: 'No matches',
    items: [
      { id: 'new', label: 'New project', run: () => run('new') },
      { id: 'open', label: 'Open recent', run: () => run('open') },
      { id: 'settings', label: 'Settings', run: () => run('settings') },
    ],
  };
  document.body.append(element);
  const input = element.querySelector('input')!;
  const options = (): HTMLElement[] => [
    ...element.querySelectorAll<HTMLElement>('[role="row"] button'),
  ];
  const active = (): string =>
    document
      .getElementById(input.getAttribute('aria-activedescendant') ?? '')
      ?.textContent?.trim() ?? '';
  return { run, input, options, active };
}

describe('command with real input', () => {
  it('typing filters and Enter runs the active command', async () => {
    const { run, input, options } = mount();
    await userEvent.click(input);
    await userEvent.keyboard('sett');
    await vi.waitFor(() => expect(options()).toHaveLength(1));
    await userEvent.keyboard('{Enter}');
    expect(run).toHaveBeenCalledExactlyOnceWith('settings');
  });

  it('arrows move the active command and stop at the ends', async () => {
    const { input, active } = mount();
    await userEvent.click(input);
    await userEvent.keyboard('{ArrowUp}{ArrowUp}');
    await vi.waitFor(() => expect(active()).toBe('New project'));
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}');
    await vi.waitFor(() => expect(active()).toBe('Settings'));
    expect(document.activeElement).toBe(input);
  });

  it('a click on a row runs it', async () => {
    const { run, options } = mount();
    await userEvent.click(options()[1]!);
    expect(run).toHaveBeenCalledExactlyOnceWith('open');
  });
});
