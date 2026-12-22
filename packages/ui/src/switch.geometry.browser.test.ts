// @vitest-environment node
//
// The switch thumb and the other fixed-size factory buttons' marks, measured in Chromium against the
// checked-in `styles.css`. The stylesheet ships no preflight, so a `<button>` that sets no padding
// keeps the browser's `1px 6px`, which shifts the thumb out of its track and squeezes a sized child.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from '@playwright/test';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { scaledTimeout as scaled } from './timeout-scale.test.support.js';

const here = dirname(fileURLToPath(import.meta.url));
const island = readFileSync(resolve(here, '../styles.css'), 'utf8');
// The entry is written outside the package, where a bare `@statebloom/view` does not resolve.
const viewPath = fileURLToPath(import.meta.resolve('@statebloom/view'));

const entry = `
import { registerIcons, svg } from ${JSON.stringify(viewPath)};
import { defineCheckbox } from ${JSON.stringify(resolve(here, 'checkbox.ts'))};
import { defineDatePicker } from ${JSON.stringify(resolve(here, 'date-picker.ts'))};
import { defineSwitch } from ${JSON.stringify(resolve(here, 'switch.ts'))};
const glyph = svg\`<path d="M0 0h24v24H0z" />\`;
registerIcons({ ArrowLeft: glyph, ArrowRight: glyph, Calendar: glyph });
defineCheckbox();
defineDatePicker();
defineSwitch();
document.getElementById('off').configuration = { checked: false, label: 'Off' };
document.getElementById('on').configuration = { checked: true, label: 'On' };
document.getElementById('mixed').configuration = { checked: false, indeterminate: true, label: 'Mixed' };
document.getElementById('date').configuration = { label: 'Date', value: '2026-01-15' };
`;

async function bundle(): Promise<string> {
  const entryFile = join(mkdtempSync(join(tmpdir(), 'sb-switch-geometry-')), 'entry.ts');
  writeFileSync(entryFile, entry);
  const result = await build({
    configFile: false,
    envFile: false,
    logLevel: 'silent',
    root: here,
    build: { write: false, target: 'esnext', minify: false, rollupOptions: { input: entryFile } },
  });
  const outputs = (Array.isArray(result) ? result : [result]).flatMap((r) =>
    'output' in r ? r.output : []
  );
  const chunk = outputs.find((o) => o.type === 'chunk' && o.isEntry);
  if (chunk?.type !== 'chunk') throw new Error('vite produced no chunk');
  return chunk.code;
}

let browser: Browser | undefined;
let page: Page;
let code: string;

beforeAll(async () => {
  code = await bundle();
  browser = await chromium.launch();
  page = await browser.newPage();
}, scaled(60_000));

afterAll(async () => {
  await page?.close().catch(() => undefined);
  await browser?.close().catch(() => undefined);
}, scaled(30_000));

async function load(dir: 'ltr' | 'rtl'): Promise<void> {
  // A fresh document per load: the bundle registers its elements once per window.
  await page.goto('about:blank');
  await page.setContent(
    `<!doctype html><html dir="${dir}" data-theme="light"><head></head><body>` +
      '<sb-switch id="off"></sb-switch><sb-switch id="on"></sb-switch>' +
      '<sb-checkbox id="mixed"></sb-checkbox><sb-date-picker id="date"></sb-date-picker>' +
      '</body></html>'
  );
  await page.addStyleTag({ content: island });
  await page.addScriptTag({ content: code, type: 'module' });
  await page.locator('#on [role=switch]').waitFor();
}

/** The space between a button's only child and each of the button's edges. */
const insets = (selector: string) =>
  page.$eval(selector, (button) => {
    const child = button.firstElementChild!;
    const outer = button.getBoundingClientRect();
    const inner = child.getBoundingClientRect();
    return {
      top: inner.top - outer.top,
      right: outer.right - inner.right,
      bottom: outer.bottom - inner.bottom,
      left: inner.left - outer.left,
      width: inner.width,
    };
  });

describe('styles.css: fixed-size button children without preflight in Chromium', () => {
  it.each(['ltr', 'rtl'] as const)(
    'the switch thumb sits inside its track with equal end insets (%s)',
    async (dir) => {
      await load(dir);
      const off = await insets('#off [role=switch]');
      const on = await insets('#on [role=switch]');
      // The end the thumb rests against: left for off in LTR, mirrored by RTL.
      const [offEnd, onEnd] = dir === 'ltr' ? [off.left, on.right] : [off.right, on.left];
      expect(offEnd).toBeCloseTo(3);
      expect(onEnd).toBeCloseTo(offEnd);
      for (const thumb of [off, on]) {
        expect(Math.min(thumb.left, thumb.right)).toBeCloseTo(offEnd);
        expect(thumb.top).toBeCloseTo(thumb.bottom);
      }
    }
  );

  it('keeps the indeterminate checkbox mark at its own width', async () => {
    await load('ltr');
    expect((await insets('#mixed [role=checkbox]')).width).toBeCloseTo(10);
  });

  it('keeps the date picker month arrows at their icon size', async () => {
    await load('ltr');
    await page.locator('#date [data-dp-trigger]').click();
    expect((await insets('[data-dp-prev-month]')).width).toBeCloseTo(16);
    expect((await insets('[data-dp-next-month]')).width).toBeCloseTo(16);
  });
});
