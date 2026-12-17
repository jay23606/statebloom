// @vitest-environment node
//
// `DeclarativeFormElement` pointer and focus behaviour observed in real browser engines. Neither
// jsdom nor happy-dom has layout, so only a real engine shows whether a summary rendered on blur
// moves Submit or Cancel between `mousedown` and `mouseup` and swallows the click. The form source is
// bundled by Vite and served from a loopback origin with a small fixture page.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  chromium,
  firefox,
  webkit,
  type Browser,
  type BrowserType,
  type Page,
} from '@playwright/test';
import { build } from 'vite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { scaledTimeout as scaled } from '../timeout-scale.test.support.js';

const here = dirname(fileURLToPath(import.meta.url));
const formPath = resolve(here, 'declarative-form-element.ts');

// `window.calls` records what reached the page: each `submit` event of the inner form (captured on
// the document, so it counts whether or not the form handles it), `cancel` and `commit`.
const entry = `
import { defineDeclarativeForm } from ${JSON.stringify(formPath)};
defineDeclarativeForm();
window.calls = [];
document.addEventListener('submit', () => window.calls.push('submit'), true);
const form = document.getElementById('form');
form.configuration = {
  cancelLabel: 'Cancel',
  fields: [
    { inputMode: 'email', kind: 'input', label: 'Email', name: 'email' },
    { kind: 'input', label: 'Name', name: 'name' },
  ],
  initialValues: { email: '', name: '' },
  onCancel: () => window.calls.push('cancel'),
  onCommit: () => { window.calls.push('commit'); },
  parse: (draft) =>
    String(draft.email).includes('@')
      ? { data: draft, success: true }
      : { error: { issues: [{ message: 'invalid', path: ['email'] }] }, success: false },
  submitLabel: 'Save',
  testIds: { cancel: 'cancel', submit: 'submit' },
};
window.ready = true;
`;

// The summary gets the padding and border of its real styling (\`formClasses.error\`), so inserting
// it moves the buttons by about as much as it does in an application.
const fixture = `<!doctype html><meta charset="utf-8"><title>declarative form fixture</title>
<style>
  [role='alert'] { border: 1px solid; padding: 12px; }
  button { padding: 8px 16px; }
</style>
<sb-declarative-form id="form"></sb-declarative-form>
<script type="module" src="/bundle.js"></script>`;

async function bundle(): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), 'sb-declarative-form-'));
  try {
    const entryFile = join(dir, 'entry.ts');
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
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
}

const engines: readonly (readonly [string, BrowserType])[] = [
  ['chromium', chromium],
  ['firefox', firefox],
  ['webkit', webkit],
];

let server: Server;
let code: string;

beforeAll(async () => {
  code = await bundle();
  server = createServer((req, res) => {
    if (req.url === '/bundle.js') {
      res.setHeader('content-type', 'text/javascript');
      res.end(code);
    } else {
      res.setHeader('content-type', 'text/html');
      res.end(fixture);
    }
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
}, scaled(60_000));

afterAll(() => {
  server?.close();
});

const calls = (page: Page): Promise<string[]> =>
  page.evaluate(() => (globalThis as unknown as { calls: string[] }).calls);

/** One press and release of the primary button at the centre `selector` had before the press, as a
 * user aiming at it does. */
async function clickWhereItWas(page: Page, selector: string): Promise<void> {
  const box = await page.locator(selector).boundingBox();
  if (box === null) throw new Error(`${selector} is not rendered`);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.up();
}

describe.each(engines)('sb-declarative-form pointer and focus in %s', (_name, type) => {
  let browser: Browser | undefined;
  let page: Page;

  beforeAll(async () => {
    browser = await type.launch();
  }, scaled(60_000));

  afterAll(async () => {
    await page?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
  }, scaled(30_000));

  beforeEach(async () => {
    await page?.close().catch(() => undefined);
    page = await browser!.newPage();
    const { port } = server.address() as AddressInfo;
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.waitForFunction(() => (globalThis as { ready?: boolean }).ready === true);
    await page.waitForSelector('input[name="email"]');
  }, scaled(30_000));

  it('the first click on Submit after typing an invalid email submits the form', async () => {
    await page.click('input[name="email"]');
    await page.keyboard.type('jane');

    await clickWhereItWas(page, '[data-testid="submit"]');

    expect(await calls(page)).toEqual(['submit']);
    expect(await page.getAttribute('input[name="email"]', 'aria-invalid')).toBe('true');
    expect(await page.locator('[role="alert"]').count()).toBe(1);
  });

  it('the first click on Cancel after typing an invalid email cancels', async () => {
    await page.click('input[name="email"]');
    await page.keyboard.type('jane');

    await clickWhereItWas(page, '[data-testid="cancel"]');

    expect(await calls(page)).toEqual(['cancel']);
    // The blur still validates the field, once the press has ended.
    expect(await page.getAttribute('input[name="email"]', 'aria-invalid')).toBe('true');
  });

  it('a blur from the keyboard still shows the error at once', async () => {
    await page.click('input[name="email"]');
    await page.keyboard.type('jane');

    await page.keyboard.press('Tab');

    expect(await page.getAttribute('input[name="email"]', 'aria-invalid')).toBe('true');
    expect(await calls(page)).toEqual([]);
  });
});
