// Documented interactions of the breadcrumb, driven with real input in each engine.
import './test-setup.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from '@statebloom/view/view';
import { breadcrumb } from './breadcrumb.js';

afterEach(() => document.body.replaceChildren());

function mount(onClick: () => void): HTMLAnchorElement {
  const host = document.createElement('div');
  // A followed link would navigate the test frame away.
  host.addEventListener('click', (event) => event.preventDefault());
  document.body.append(host);
  render(
    breadcrumb({
      items: [
        { href: '#home', label: 'Home', onClick },
        { href: '#report', label: 'Report' },
      ],
    }),
    host
  );
  return host.querySelector('a')!;
}

describe('breadcrumb with real input', () => {
  it('a click follows a crumb', async () => {
    const onClick = vi.fn();
    await userEvent.click(mount(onClick));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('Enter follows the focused crumb', async () => {
    const onClick = vi.fn();
    mount(onClick).focus();
    await userEvent.keyboard('{Enter}');
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
