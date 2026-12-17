// @vitest-environment node
//
// `PopoverElement` closes when keyboard focus leaves it, driven with real key presses: Tab past the
// content's last control, or Shift+Tab from the trigger, closes the panel, while moving between the
// trigger and the content keeps it open. Escape still closes it when the focused element is gone
// (a click on the content's text leaves focus on `<body>`). jsdom has no sequential focus
// navigation, so only a real engine shows these. WebKit is left out: its Tab skips buttons unless
// the platform's full keyboard access is on.
import { chromium, firefox, type Browser, type BrowserType, type Page } from '@playwright/test';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { scaledTimeout as scaled } from '../timeout-scale.test.support.js';
import { overlaySource, serveFixture, type FixtureServer } from './overlay-browser.test.support.js';

const entry = `
import { PopoverElement } from ${overlaySource('popover-element.ts')};
customElements.define('sb-popover', PopoverElement);
window.ready = true;
`;

const body = `<button id="before">Before</button>
<sb-popover>
  <button id="share" data-popover-trigger>Share</button>
  <div id="panel" data-popover-content><p id="text">Anyone with the link can view.</p>
    <button id="copy">Copy link</button><a id="email" href="#email">Email</a></div>
</sb-popover>
<button id="after">Due date</button>`;

const focused = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const active = document.activeElement;
    return active === null || active === document.body ? '<body>' : active.id;
  });

const isOpen = (page: Page): Promise<boolean> =>
  page.evaluate(() => document.getElementById('share')!.getAttribute('aria-expanded') === 'true');

const engines: readonly (readonly [string, BrowserType])[] = [
  ['chromium', chromium],
  ['firefox', firefox],
];

let fixture: FixtureServer;

beforeAll(async () => {
  fixture = await serveFixture(entry, body);
}, 60_000);

afterAll(() => {
  fixture?.close();
});

describe.each(engines)('PopoverElement focus leaving in %s', (_name, type) => {
  let browser: Browser | undefined;
  let page: Page;

  beforeAll(async () => {
    browser = await type.launch();
  }, scaled(60_000));

  afterAll(async () => {
    await browser?.close().catch(() => undefined);
  }, scaled(30_000));

  afterEach(async () => {
    await page?.close().catch(() => undefined);
  });

  /** A fresh page with the popover opened from the keyboard: focus is on "Copy link". */
  const openFromKeyboard = async (): Promise<void> => {
    page = await browser!.newPage();
    await page.goto(fixture.url);
    await page.waitForFunction(() => (globalThis as { ready?: boolean }).ready === true);
    await page.focus('#share');
    await page.keyboard.press('Enter');
    // A `popovertarget` trigger opens through the popover's `toggle` event, a task after the key.
    await page.waitForFunction(() => document.activeElement?.id === 'copy');
    expect(await isOpen(page)).toBe(true);
  };

  it('stays open while Tab moves inside the content and back to the trigger', async () => {
    await openFromKeyboard();
    await page.keyboard.press('Tab');
    expect(await focused(page)).toBe('email');
    expect(await isOpen(page)).toBe(true);
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Shift+Tab');
    expect(await focused(page)).toBe('share');
    expect(await isOpen(page)).toBe(true);
  });

  it('closes when Tab moves focus past the content to the next control', async () => {
    await openFromKeyboard();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    expect(await focused(page)).toBe('after');
    expect(await isOpen(page)).toBe(false);
    expect(await page.locator('#panel').isVisible()).toBe(false);
  });

  it('closes when Shift+Tab moves focus from the trigger to the control before it', async () => {
    await openFromKeyboard();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Shift+Tab');
    expect(await focused(page)).toBe('before');
    expect(await isOpen(page)).toBe(false);
  });

  it('closes on Escape and returns focus to the trigger after a click on the content text', async () => {
    await openFromKeyboard();
    await page.click('#text');
    expect(await focused(page)).toBe('<body>');
    expect(await isOpen(page)).toBe(true);
    await page.keyboard.press('Escape');
    expect(await isOpen(page)).toBe(false);
    expect(await focused(page)).toBe('share');
  });
});
