// @vitest-environment node
//
// What a `<form>` submits for `<sb-input>`, `<sb-input-otp>` and `<sb-textarea>`, read from `new FormData(form)` in
// real browser engines. jsdom's `attachInternals()` has no `setFormValue`, so only a real engine
// shows which entries the host element and the inner native `<input>` contribute under each naming
// combination. The element sources are bundled by Vite and served from a loopback origin.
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

const here = dirname(fileURLToPath(import.meta.url));
const inputPath = resolve(here, 'input.ts');
const otpPath = resolve(here, 'input-otp.ts');
const textareaPath = resolve(here, 'textarea.ts');

type Pairs = readonly (readonly [string, string])[];

interface NamingCase {
  /** Render `<sb-input>` with a prefix addon, the second render site of its inner control. */
  readonly addon?: boolean;
  /** `configuration.name`, which lands on the inner native control unless the host has a name. */
  readonly configName?: string;
  readonly disabled?: boolean;
  /** The `name` attribute set on the host element before the first render, if any. */
  readonly hostName?: string;
  /** The `name` attribute set on the host element after the first render; `null` removes it. */
  readonly hostNameLater?: string | null;
  readonly id: string;
  /** The typed value; `''` leaves the control empty. */
  readonly value: string;
}

const namingCases: readonly NamingCase[] = [
  { configName: 'cfg', id: 'config-only', value: '123456' },
  { hostName: 'host', id: 'host-only', value: '123456' },
  { configName: 'same', hostName: 'same', id: 'both-same', value: '123456' },
  { configName: 'cfg', hostName: 'host', id: 'both-different', value: '123456' },
  { hostName: 'host', id: 'host-empty', value: '' },
  { configName: 'cfg', disabled: true, hostName: 'host', id: 'host-disabled', value: '123456' },
  { configName: 'cfg', hostName: '', id: 'host-name-empty', value: '123456' },
  { configName: 'cfg', hostNameLater: 'host', id: 'host-name-added', value: '123456' },
  { configName: 'cfg', hostName: 'host', hostNameLater: null, id: 'host-name-removed', value: '1' },
  { addon: true, configName: 'cfg', hostName: 'host', id: 'addon-both', value: '123456' },
  { addon: true, configName: 'cfg', hostNameLater: 'host', id: 'addon-added', value: '123456' },
  {
    addon: true,
    configName: 'cfg',
    hostName: 'host',
    hostNameLater: null,
    id: 'addon-removed',
    value: '123456',
  },
];

const kinds = ['input', 'input-otp', 'textarea'] as const;

const entry = `
import { defineInput } from ${JSON.stringify(inputPath)};
import { defineInputOtp } from ${JSON.stringify(otpPath)};
import { defineTextarea } from ${JSON.stringify(textareaPath)};
defineInput();
defineInputOtp();
defineTextarea();
const cases = ${JSON.stringify(namingCases)};
for (const kind of ${JSON.stringify(kinds)}) {
  for (const c of cases) {
    const el = document.getElementById(kind + '-' + c.id);
    if (c.hostName !== undefined) el.setAttribute('name', c.hostName);
    el.configuration = {
      label: c.id,
      value: c.value,
      ...(c.configName === undefined ? {} : { name: c.configName }),
      ...(c.disabled === true ? { disabled: true } : {}),
      ...(c.addon === true && kind === 'input'
        ? { prefixAddon: { kind: 'text', content: '$' } }
        : {}),
    };
    if (c.hostNameLater === null) el.removeAttribute('name');
    else if (c.hostNameLater !== undefined) el.setAttribute('name', c.hostNameLater);
  }
}
window.entries = (formId) => [...new FormData(document.getElementById(formId))].map(([k, v]) => [k, String(v)]);
window.ready = true;
`;

const fixture = `<!doctype html><meta charset="utf-8"><title>input fixture</title>
${kinds
  .flatMap((kind) =>
    namingCases.map(
      (c) => `<form id="form-${kind}-${c.id}"><sb-${kind} id="${kind}-${c.id}"></sb-${kind}></form>`
    )
  )
  .join('\n')}
<script type="module" src="/bundle.js"></script>`;

async function bundle(): Promise<string> {
  const entryFile = join(mkdtempSync(join(tmpdir(), 'sb-input-')), 'entry.ts');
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

/** Every `[name, value]` pair a case submits. A host with a non-empty `name` is the only submitter;
 * otherwise the inner control submits under `configuration.name`. An empty host `name` makes the
 * platform skip the host's entry, so it does not count as a host name. A disabled control submits
 * nothing from either element. */
const expected = (c: NamingCase): Pairs => {
  if (c.disabled === true) return [];
  const host = c.hostNameLater === undefined ? c.hostName : (c.hostNameLater ?? undefined);
  if (host !== undefined && host !== '') return [[host, c.value]];
  return c.configName === undefined ? [] : [[c.configName, c.value]];
};

describe.each(engines)('sb-input, sb-input-otp and sb-textarea FormData in %s', (_name, type) => {
  let browser: Browser | undefined;
  let context: BrowserContext | undefined;
  let page: Page;

  beforeAll(async () => {
    browser = await type.launch();
    context = await browser.newContext();
    page = await context.newPage();
    const { port } = server.address() as AddressInfo;
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.waitForFunction(() => (globalThis as { ready?: boolean }).ready === true);
  }, scaled(60_000));

  // Close the page, then the context, then the browser, each independent of the others so a
  // browser that failed to launch (or a close that throws) cannot leave the process running.
  afterAll(async () => {
    await page?.close().catch(() => undefined);
    await context?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
  }, scaled(30_000));

  // The fixture's `window.entries` reads `new FormData(form)`; its result is plain JSON.
  const entries = async (formId: string): Promise<Pairs> =>
    (await page.evaluate(`window.entries(${JSON.stringify(formId)})`)) as Pairs;

  describe.each(kinds)('<sb-%s>', (kind) => {
    it.each(namingCases)(
      'submits the raw string once, from the host when it has a name: $id',
      async (c) => {
        expect(await entries(`form-${kind}-${c.id}`)).toEqual(expected(c));
      }
    );
  });
});
