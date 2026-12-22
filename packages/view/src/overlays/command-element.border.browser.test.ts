// @vitest-environment node
//
// The command list's row buttons on a page with no CSS reset: the prebuilt ui stylesheet ships no
// preflight, so only the element's own classes remove the browser's `outset` button border. jsdom
// resolves no stylesheet, so this runs in a real engine against the checked-in `styles.css`.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { scaledTimeout as scaled } from '../timeout-scale.test.support.js';
import { overlaySource, serveFixture, type FixtureServer } from './overlay-browser.test.support.js';

const stylesheet = readFileSync(
  resolve(fileURLToPath(new URL('.', import.meta.url)), '../../../ui/styles.css'),
  'utf8'
);

const entry = `
import { defineCommand } from ${overlaySource('command-element.ts')};
defineCommand();
document.getElementById('palette').configuration = {
  label: 'Commands',
  items: ['one', 'two', 'three'].map((id) => ({ id, label: id, run: () => {} })),
};
window.ready = true;
`;

let server: FixtureServer;
let browser: Browser;
let page: Page;

beforeAll(async () => {
  server = await serveFixture(entry, '<sb-command id="palette"></sb-command>');
  browser = await chromium.launch();
  page = await browser.newPage();
  await page.goto(server.url);
  await page.waitForFunction(() => 'ready' in window);
  await page.addStyleTag({ content: stylesheet });
}, scaled(60_000));

afterAll(async () => {
  await browser?.close();
  server?.close();
}, scaled(30_000));

describe('command row borders without a CSS reset', () => {
  it.each(['light', 'dark', 'high-contrast'])(
    'draws no button border, and keeps the divider and active row, in the %s theme',
    async (theme) => {
      const painted = await page.evaluate((name) => {
        document.documentElement.dataset.theme = name;
        const buttons = [...document.querySelectorAll('[role="gridcell"]')];
        // The row background transitions; read its end state.
        for (const animation of document.getAnimations()) animation.finish();
        const divider = getComputedStyle(document.querySelector('[role="row"]')!);
        return {
          borders: buttons.map((button) => getComputedStyle(button).borderStyle),
          backgrounds: buttons.map((button) => getComputedStyle(button).backgroundColor),
          dividerStyle: divider.borderBottomStyle,
          dividerWidth: Number.parseFloat(divider.borderBottomWidth),
        };
      }, theme);
      expect(painted.borders).toEqual(['none', 'none', 'none']);
      expect(painted.dividerStyle).toBe('solid');
      expect(painted.dividerWidth).toBeGreaterThan(0);
      expect(painted.backgrounds[0]).not.toBe(painted.backgrounds[1]);
    },
    scaled(30_000)
  );
});
