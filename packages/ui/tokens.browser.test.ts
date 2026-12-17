// @vitest-environment node
//
// Which theme tokens.css applies, observed in Chromium with the OS preferences emulated: media
// queries, the cascade between the theme blocks and var() substitution need a real engine. The page
// loads tokens.css and variants.css as Tailwind compiles them, with one `dark:` utility.
import { readFileSync } from 'node:fs';
import { chromium, type Browser, type Page } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { compileTailwind } from '../../scripts/statebloom-guards/design-tokens.mjs';
import { scaledTimeout as scaled } from './src/timeout-scale.test.support.js';

const read = (file: string): string => readFileSync(new URL(file, import.meta.url), 'utf8');

const PINNED = ['light', 'dark', 'high-contrast', 'dark-high-contrast'] as const;
// `dark:` on an arbitrary property, assembled from pieces: Tailwind's source detection reads this
// file when it builds styles.css, and a whole class name here would add a rule there.
const PROBE_CLASS = ['dark:[--probe', 'dark]'].join(':');

let browser: Browser | undefined;
let page: Page;
let css: string;

beforeAll(async () => {
  css = await compileTailwind([PROBE_CLASS], [read('./tokens.css'), read('./variants.css')]);
  browser = await chromium.launch();
  page = await browser.newPage();
}, scaled(60_000));

afterAll(async () => {
  await page?.close().catch(() => undefined);
  await browser?.close().catch(() => undefined);
}, scaled(30_000));

/** Load the page with `<html data-theme>` set to `theme` (none when undefined) and `extraCss`. */
async function load(theme: string | undefined, extraCss = ''): Promise<void> {
  const attr = theme === undefined ? '' : ` data-theme="${theme}"`;
  const probes = PINNED.map((name) => `<div id="${name}" data-theme="${name}"></div>`).join('');
  await page.setContent(
    `<!doctype html><html${attr}><head><style>${css}${extraCss}</style></head>` +
      `<body><div id="target" class="${PROBE_CLASS}"></div>${probes}</body></html>`
  );
}

const prop = (selector: string, name: string): Promise<string> =>
  page.$eval(
    selector,
    (el, property) => getComputedStyle(el).getPropertyValue(property).trim(),
    name
  );

/** The theme whose pinned `--app-bg` and `--accent-strong` `<html>` has. */
async function appliedTheme(): Promise<string | undefined> {
  const html = [await prop('html', '--app-bg'), await prop('html', '--accent-strong')];
  for (const name of PINNED) {
    const pinned = [await prop(`#${name}`, '--app-bg'), await prop(`#${name}`, '--accent-strong')];
    if (pinned.join() === html.join()) return name;
  }
  return undefined;
}

describe('tokens.css theme selection in Chromium', () => {
  it.each([
    ['light', 'no-preference', 'light'],
    ['dark', 'no-preference', 'dark'],
    ['light', 'more', 'high-contrast'],
    ['dark', 'more', 'dark-high-contrast'],
  ] as const)(
    'with no data-theme, OS %s and contrast %s apply %s',
    async (colorScheme, contrast, expected) => {
      await page.emulateMedia({ colorScheme, contrast });
      await load(undefined);
      expect(await appliedTheme()).toBe(expected);
      const scheme = expected.startsWith('dark') ? 'dark' : 'light';
      expect(await prop('html', 'color-scheme')).toBe(scheme);
    }
  );

  it.each(PINNED)('an --accent-strong override on :root moves the focus ring in %s', async (theme) => {
    await page.emulateMedia({ colorScheme: 'light', contrast: 'no-preference' });
    await load(theme);
    expect(await prop('html', '--focus-ring')).toBe(await prop('html', '--accent-strong'));
    await load(theme, ':root { --accent-strong: rgb(255 0 0); }');
    expect(await prop('html', '--focus-ring')).toBe('rgb(255 0 0)');
  });

  it('moves the focus ring with an override when the OS picks dark-high-contrast', async () => {
    await page.emulateMedia({ colorScheme: 'dark', contrast: 'more' });
    await load(undefined, ':root { --accent-strong: rgb(255 0 0); }');
    expect(await prop('html', '--focus-ring')).toBe('rgb(255 0 0)');
  });
});

describe('the dark: variant in Chromium', () => {
  it.each([
    ['dark', 'light', 'dark'],
    ['dark-high-contrast', 'light', 'dark'],
    ['light', 'dark', ''],
    ['high-contrast', 'dark', ''],
    ['system', 'dark', 'dark'],
    ['system', 'light', ''],
    [undefined, 'dark', 'dark'],
    [undefined, 'light', ''],
  ] as const)('data-theme=%s with OS %s gives "%s"', async (theme, colorScheme, expected) => {
    await page.emulateMedia({ colorScheme, contrast: 'no-preference' });
    await load(theme);
    expect(await prop('#target', '--probe')).toBe(expected);
  });
});
