// @vitest-environment node
//
// The inspector's selected tab under forced colors. Backgrounds are replaced in forced colors, so the
// selected tab must be marked by a system-colour border, and the focus outline must survive. Only a
// real engine computes the injected stylesheet, so the file bundles `styles.ts` with Vite, injects it
// through `ensureInspectorStyles()`, and drives a Playwright page. Forced colors are emulated through
// Playwright, so the file runs in Chromium only.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const stylesPath = resolve(here, 'styles.ts');

// The tablist mirrors `InspectorElement`'s markup: the selected tab is `aria-selected="true"`.
const fixture = `<!doctype html><meta charset="utf-8"><title>inspector tab fixture</title>
<body>
<div class="sb-inspector">
<div class="sb-inspector__tabs" role="tablist" aria-label="Inspector sections">
<button class="sb-inspector__tab" id="tab-intents" role="tab" type="button" aria-selected="true" tabindex="0">Intents</button>
<button class="sb-inspector__tab" id="tab-traces" role="tab" type="button" aria-selected="false" tabindex="-1">Traces</button>
</div>
</div>
<script type="module" src="/bundle.js"></script>`;

async function bundle(): Promise<string> {
  const entryFile = join(mkdtempSync(join(tmpdir(), 'sb-inspector-tabs-')), 'entry.ts');
  writeFileSync(
    entryFile,
    `import { ensureInspectorStyles } from ${JSON.stringify(stylesPath)};\n` +
      `ensureInspectorStyles();\ndocument.body.dataset.ready = 'true';\n`
  );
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

let server: Server;
let code: string;
let url: string;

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
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
}, 60_000);

afterAll(() => {
  server?.close();
});

interface TabPaint {
  readonly pageText: string;
  readonly selectedBorderColor: string;
  readonly selectedBorderWidth: number;
  readonly selectedHeight: number;
  readonly unselectedBorderWidth: number;
  readonly unselectedHeight: number;
}

/** Computed border and size of the two tabs, plus the page's text colour (the system CanvasText under forced colors). */
const paint = (page: Page): Promise<TabPaint> =>
  page.evaluate(() => {
    const selected = document.getElementById('tab-intents')!;
    const unselected = document.getElementById('tab-traces')!;
    const selectedStyle = getComputedStyle(selected);
    return {
      selectedBorderColor: selectedStyle.borderTopColor,
      selectedBorderWidth: Number.parseFloat(selectedStyle.borderTopWidth),
      unselectedBorderWidth: Number.parseFloat(getComputedStyle(unselected).borderTopWidth),
      selectedHeight: selected.getBoundingClientRect().height,
      unselectedHeight: unselected.getBoundingClientRect().height,
      pageText: getComputedStyle(document.body).color,
    };
  });

async function openPage(
  browser: Browser,
  forcedColors: 'active' | 'none'
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.emulateMedia({ forcedColors });
  await page.goto(url);
  await page.waitForSelector('body[data-ready="true"]', { state: 'attached' });
  return { context, page };
}

describe('inspector selected tab in chromium', () => {
  let browser: Browser | undefined;

  beforeAll(async () => {
    browser = await chromium.launch();
  }, 60_000);

  afterAll(async () => {
    await browser?.close().catch(() => undefined);
  }, 30_000);

  it('has no border without forced colors', async () => {
    const { context, page } = await openPage(browser!, 'none');
    try {
      expect((await paint(page)).selectedBorderWidth).toBe(0);
    } finally {
      await context.close();
    }
  });

  it('is marked by a system-colour border under forced colors, at the same size as the others', async () => {
    const { context, page } = await openPage(browser!, 'active');
    try {
      const painted = await paint(page);
      expect(painted.selectedBorderWidth).toBe(1);
      expect(painted.selectedBorderColor).toBe(painted.pageText);
      expect(painted.unselectedBorderWidth).toBe(0);
      expect(painted.selectedHeight).toBe(painted.unselectedHeight);
    } finally {
      await context.close();
    }
  });

  it('keeps the focus outline on the selected tab under forced colors', async () => {
    const { context, page } = await openPage(browser!, 'active');
    try {
      await page.keyboard.press('Tab');
      const outline = await page.evaluate(() => {
        const cs = getComputedStyle(document.getElementById('tab-intents')!);
        return { style: cs.outlineStyle, width: Number.parseFloat(cs.outlineWidth) };
      });
      expect(outline.style).not.toBe('none');
      expect(outline.width).toBeGreaterThan(0);
    } finally {
      await context.close();
    }
  });
});
