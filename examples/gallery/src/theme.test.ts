// public/theme.js, run as the browser runs a classic script: it reads `?theme=` and sets
// <html data-theme>, falling back to `system`.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

const SCRIPT = readFileSync(new URL('../public/theme.js', import.meta.url), 'utf8');
const THEME_IDS = [
  'system',
  'light',
  'dark',
  'high-contrast',
  'dark-high-contrast',
  'latte',
  'frappe',
  'macchiato',
  'mocha',
];

function themeFor(search: string): string | undefined {
  const dataset: Record<string, string> = {};
  runInNewContext(SCRIPT, {
    URLSearchParams,
    location: { search },
    document: { documentElement: { dataset } },
  });
  return dataset.theme;
}

describe('theme.js', () => {
  it.each(THEME_IDS)('applies ?theme=%s', (id) => {
    expect(themeFor(`?theme=${id}`)).toBe(id);
  });

  it.each(['', '?theme=', '?theme=solarized', '?theme=Mocha', '?theme=default', '?theme=toString'])(
    'falls back to system for %j',
    (search) => {
      expect(themeFor(search)).toBe('system');
    }
  );
});
