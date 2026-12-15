// @vitest-environment node
//
// What a `<form>` submits for `<sb-select>` and `<sb-radio-group>`, read from `new FormData(form)` in
// real browser engines. Both roots submit through `ElementInternals` under their host `name`; jsdom's
// `attachInternals()` has no `setFormValue`, so only a real engine shows which entries the platform
// builds. The element sources are bundled by Vite and served from a loopback origin.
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
  type BrowserContext,
  type BrowserType,
  type Page,
} from '@playwright/test';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { scaledTimeout as scaled } from './timeout-scale.test.support.js';

const here = dirname(fileURLToPath(import.meta.url));
const selectPath = resolve(here, 'overlays/select.ts');
const radioGroupPath = resolve(here, 'radio-group.ts');

type Pairs = readonly (readonly [string, string])[];

interface FormCase {
  /** A radio whose value the script clicks after the page is ready. */
  readonly click?: string;
  /** The root's own `disabled` attribute. */
  readonly disabled?: boolean;
  /** Every `[name, value]` pair the form must hold, in order. */
  readonly expected: Pairs;
  /** The root sits in a `<fieldset disabled>`. */
  readonly fieldset?: boolean;
  readonly id: string;
  readonly kind: 'radio' | 'select' | 'select-multiple';
  /** `true` adds the `multiple` attribute after the page is ready; `false` removes it. */
  readonly multipleLater?: boolean;
  /** The `name` attribute in the markup, if any. */
  readonly name?: string;
  /** The `name` attribute set after the page is ready; `null` removes it. */
  readonly nameLater?: string | null;
  /** The `value` attribute in the markup (single select, radio group). */
  readonly value?: string;
  /** The `values` property set after the page is ready (multiple select). */
  readonly values?: readonly string[];
}

const formCases: readonly FormCase[] = [
  // Single select: the selected option's value under the host `name`, like a native `<select>`.
  { expected: [['host', 'b']], id: 'select', kind: 'select', name: 'host', value: 'b' },
  { expected: [], id: 'select-no-name', kind: 'select', value: 'b' },
  { expected: [], id: 'select-empty', kind: 'select', name: 'host' },
  { disabled: true, expected: [], id: 'select-disabled', kind: 'select', name: 'host', value: 'b' },
  { expected: [], fieldset: true, id: 'select-fieldset', kind: 'select', name: 'host', value: 'b' },
  { expected: [], id: 'select-name-empty', kind: 'select', name: '', value: 'b' },
  {
    expected: [['host', 'b']],
    id: 'select-name-added',
    kind: 'select',
    nameLater: 'host',
    value: 'b',
  },
  {
    expected: [],
    id: 'select-name-removed',
    kind: 'select',
    name: 'host',
    nameLater: null,
    value: 'b',
  },
  {
    expected: [['renamed', 'b']],
    id: 'select-name-renamed',
    kind: 'select',
    name: 'host',
    nameLater: 'renamed',
    value: 'b',
  },
  {
    expected: [['host', 'b']],
    id: 'select-multiple-added',
    kind: 'select',
    multipleLater: true,
    name: 'host',
    value: 'b',
  },
  // Multiple select: one entry per selected value, like a native `<select multiple>`.
  {
    expected: [
      ['host', 'a'],
      ['host', 'c'],
    ],
    id: 'multi',
    kind: 'select-multiple',
    name: 'host',
    values: ['a', 'c'],
  },
  { expected: [], id: 'multi-no-name', kind: 'select-multiple', values: ['a', 'c'] },
  { expected: [], id: 'multi-empty', kind: 'select-multiple', name: 'host' },
  {
    disabled: true,
    expected: [],
    id: 'multi-disabled',
    kind: 'select-multiple',
    name: 'host',
    values: ['a', 'c'],
  },
  {
    expected: [],
    fieldset: true,
    id: 'multi-fieldset',
    kind: 'select-multiple',
    name: 'host',
    values: ['a', 'c'],
  },
  { expected: [], id: 'multi-name-empty', kind: 'select-multiple', name: '', values: ['a', 'c'] },
  {
    expected: [
      ['host', 'a'],
      ['host', 'c'],
    ],
    id: 'multi-name-added',
    kind: 'select-multiple',
    nameLater: 'host',
    values: ['a', 'c'],
  },
  {
    expected: [],
    id: 'multi-name-removed',
    kind: 'select-multiple',
    name: 'host',
    nameLater: null,
    values: ['a', 'c'],
  },
  {
    expected: [
      ['renamed', 'a'],
      ['renamed', 'c'],
    ],
    id: 'multi-name-renamed',
    kind: 'select-multiple',
    name: 'host',
    nameLater: 'renamed',
    values: ['a', 'c'],
  },
  {
    expected: [['host', 'a']],
    id: 'multi-multiple-removed',
    kind: 'select-multiple',
    multipleLater: false,
    name: 'host',
    values: ['a', 'c'],
  },
  // Radio group: the checked radio's value under the host `name`, like native radios sharing a name.
  { expected: [['host', 'b']], id: 'radio', kind: 'radio', name: 'host', value: 'b' },
  { expected: [], id: 'radio-no-name', kind: 'radio', value: 'b' },
  { expected: [], id: 'radio-empty', kind: 'radio', name: 'host' },
  { disabled: true, expected: [], id: 'radio-disabled', kind: 'radio', name: 'host', value: 'b' },
  { expected: [], fieldset: true, id: 'radio-fieldset', kind: 'radio', name: 'host', value: 'b' },
  { expected: [], id: 'radio-name-empty', kind: 'radio', name: '', value: 'b' },
  {
    expected: [['host', 'b']],
    id: 'radio-name-added',
    kind: 'radio',
    nameLater: 'host',
    value: 'b',
  },
  {
    expected: [],
    id: 'radio-name-removed',
    kind: 'radio',
    name: 'host',
    nameLater: null,
    value: 'b',
  },
  {
    expected: [['renamed', 'b']],
    id: 'radio-name-renamed',
    kind: 'radio',
    name: 'host',
    nameLater: 'renamed',
    value: 'b',
  },
  {
    click: 'c',
    expected: [['host', 'c']],
    id: 'radio-clicked',
    kind: 'radio',
    name: 'host',
    value: 'a',
  },
];

const options = ['a', 'b', 'c'];

const markup = (c: FormCase): string => {
  const attrs = [
    `id="${c.id}"`,
    c.name === undefined ? '' : `name="${c.name}"`,
    c.value === undefined ? '' : `value="${c.value}"`,
    c.disabled === true ? 'disabled' : '',
    c.kind === 'select-multiple' ? 'multiple' : '',
  ]
    .filter((attr) => attr !== '')
    .join(' ');
  const control =
    c.kind === 'radio'
      ? `<sb-radio-group ${attrs}>${options.map((v) => `<sb-radio value="${v}">${v}</sb-radio>`).join('')}</sb-radio-group>`
      : `<sb-select ${attrs}><sb-select-trigger>Choose</sb-select-trigger><sb-select-content>${options
          .map((v) => `<sb-select-item value="${v}">${v}</sb-select-item>`)
          .join('')}</sb-select-content></sb-select>`;
  const body = c.fieldset === true ? `<fieldset disabled>${control}</fieldset>` : control;
  return `<form id="form-${c.id}">${body}</form>`;
};

const entry = `
import { defineSelect } from ${JSON.stringify(selectPath)};
import { defineRadioGroup } from ${JSON.stringify(radioGroupPath)};
defineSelect();
defineRadioGroup();
for (const c of ${JSON.stringify(formCases)}) {
  const el = document.getElementById(c.id);
  if (c.values !== undefined) el.values = c.values;
  if (c.click !== undefined) el.querySelector('sb-radio[value="' + c.click + '"]').click();
  if (c.nameLater === null) el.removeAttribute('name');
  else if (c.nameLater !== undefined) el.setAttribute('name', c.nameLater);
  if (c.multipleLater === true) el.setAttribute('multiple', '');
  else if (c.multipleLater === false) el.removeAttribute('multiple');
}
window.entries = (formId) => [...new FormData(document.getElementById(formId))].map(([k, v]) => [k, String(v)]);
window.ready = true;
`;

const fixture = `<!doctype html><meta charset="utf-8"><title>form values fixture</title>
${formCases.map(markup).join('\n')}
<script type="module" src="/bundle.js"></script>`;

async function bundle(): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), 'sb-form-values-'));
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
}, 60_000);

afterAll(() => {
  server?.close();
});

describe.each(engines)('sb-select and sb-radio-group FormData in %s', (_name, type) => {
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

  it.each(formCases)('submits the raw value under the host name: $id', async (c) => {
    expect(await entries(`form-${c.id}`)).toEqual(c.expected);
  });
});
