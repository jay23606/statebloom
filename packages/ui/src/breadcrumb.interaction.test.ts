// Documented interactions of the breadcrumb, driven with real input in each engine.
import './test-setup.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from '@statebloom/view/view';
import { breadcrumb } from './breadcrumb.js';
import { between, tab } from './tab.test.support.js';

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
        { href: '#projects', label: 'Projects' },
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

  it('Tab and Shift+Tab move between the links', async () => {
    const home = mount(() => {});
    const host = home.closest('div')!;
    const report = host.querySelectorAll('a')[1]!;
    const { after, before } = between(host);
    before.focus();
    for (const stop of [home, report, after]) {
      await tab();
      expect(document.activeElement).toBe(stop);
    }
    await tab({ shift: true });
    expect(document.activeElement).toBe(report);
  });
});
