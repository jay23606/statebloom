// @vitest-environment node
//
// The `defineView` lifecycle for each create/define/connect order, observed in real browser engines:
// which platform callbacks fire, how often, and how many renders one signal change causes. Every
// engine follows the specification in every order: one constructor, one `connectedCallback`, one
// render effect. This is the only coverage of create, define, connect: happy-dom 21 queues
// `connectedCallback` twice when it upgrades an element on connect. The scenario
// (`define-view-late-define.test.support.ts`) is bundled by Vite and run in a page served from a
// loopback origin.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  chromium,
  firefox,
  webkit,
  type Browser,
  type BrowserContext,
  type BrowserType,
  type Page,
} from '@playwright/test';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { scaledTimeout as scaled } from './timeout-scale.test.support.js';
import { LIFECYCLE_ORDERS } from './define-view-late-define.test.support.js';

const here = dirname(fileURLToPath(import.meta.url));
const scenarioPath = resolve(here, 'define-view-late-define.test.support.ts');

const entry = `
import { LIFECYCLE_ORDERS, recordLifecycle } from ${JSON.stringify(scenarioPath)};
window.records = LIFECYCLE_ORDERS.map(({ steps }, i) => recordLifecycle(steps, 'sb-late-define-' + i));
`;

const fixture = `<!doctype html><meta charset="utf-8"><title>late define fixture</title>
<script type="module" src="/bundle.js"></script>`;

async function bundle(): Promise<string> {
  const entryFile = join(mkdtempSync(join(tmpdir(), 'sb-late-define-')), 'entry.ts');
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
}, 60_000);

afterAll(() => {
  server?.close();
});

describe.each(engines)(
  'defineView lifecycle by create/define/connect order in %s',
  (_name, type) => {
    let browser: Browser | undefined;
    let context: BrowserContext | undefined;
    let page: Page;
    let records: unknown;

    beforeAll(async () => {
      browser = await type.launch();
      context = await browser.newContext();
      page = await context.newPage();
      const { port } = server.address() as AddressInfo;
      await page.goto(`http://127.0.0.1:${port}/`);
      await page.waitForFunction(() => Reflect.has(globalThis, 'records'));
      records = await page.evaluate((): unknown => Reflect.get(globalThis, 'records'));
    }, scaled(60_000));

    // Close the page, then the context, then the browser, each independent of the others so a
    // browser that failed to launch (or a close that throws) cannot leave the process running.
    afterAll(async () => {
      await page?.close().catch(() => undefined);
      await context?.close().catch(() => undefined);
      await browser?.close().catch(() => undefined);
    }, scaled(30_000));

    it('fires each callback once and renders once per change, in every order', () => {
      expect(records).toEqual(
        LIFECYCLE_ORDERS.map(({ spec }) => ({
          events: spec,
          perChange: { commits: 1, renders: 1 },
        }))
      );
    });
  }
);
