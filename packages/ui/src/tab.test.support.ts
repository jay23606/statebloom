// A real Tab press that visits every control, in each engine.
import { server, userEvent } from 'vitest/browser';

/** macOS WebKit's plain Tab skips buttons and links unless full keyboard access is on. */
const needsOption = server.browser === 'webkit' && server.platform === 'darwin';

export async function tab({ shift = false } = {}): Promise<void> {
  if (!needsOption) return userEvent.tab({ shift });
  await userEvent.keyboard(shift ? '{Shift>}{Alt>}{Tab}{/Alt}{/Shift}' : '{Alt>}{Tab}{/Alt}');
}

/** `element` between two text fields, which a Tab reaches in every engine. */
export function between(element: Element): {
  after: HTMLInputElement;
  before: HTMLInputElement;
} {
  const field = (label: string): HTMLInputElement => {
    const input = document.createElement('input');
    input.setAttribute('aria-label', label);
    return input;
  };
  const before = field('before');
  const after = field('after');
  element.before(before);
  element.after(after);
  return { after, before };
}
