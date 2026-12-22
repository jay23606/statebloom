// @vitest-environment node
// Node only: builds a production bundle and reads it.
//
// The shared NODE_ENV probes resolve to production inside a real production-built browser
// bundle that has no `process` global. Executes the actual Vite-bundled source in Chromium (not a
// Node unit test with `process.env.NODE_ENV` mutated), once as production and once as development
// (positive control: the same entry must take the fail-loud/tracing path there).
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { build } from 'vite';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const environmentPath = resolve(here, 'environment.ts');
const defineElementPath = resolve(here, 'define-element.ts');
const tracePath = resolve(here, '../../observe/src/trace.ts');

const entry = `
import { isProductionEnvironment } from ${JSON.stringify(environmentPath)};
import { defineElement } from ${JSON.stringify(defineElementPath)};
import { instrument, traced } from ${JSON.stringify(tracePath)};
const events = [];
const source = { query: async () => ({ rows: [], count: 0 }), subscribe: () => () => {} };
const wrapped = instrument('probe', source, (e) => events.push(e));
await wrapped.query({});
await traced('probe', 'op', {}, (e) => events.push(e), async () => 42);
const optedIn = [];
const sampled = instrument('probe', source, (e) => optedIn.push(e), { enabled: true });
await sampled.query({});
await traced('probe', 'op', {}, (e) => optedIn.push(e), async () => 42, { enabled: true });
class First extends HTMLElement {}
defineElement('sb-prod-mode-probe', First);
const warnings = [];
console.warn = (...a) => warnings.push(String(a[0]));
let collision;
try {
  defineElement('sb-prod-mode-probe', class extends HTMLElement {});
  collision = 'warn-and-continue';
} catch (e) { collision = { thrown: e.message }; }
globalThis.modeProof = {
  viteProd: import.meta.env.PROD,
  processType: typeof globalThis.process,
  runtimeProduction: isProductionEnvironment(),
  tracePassthrough: wrapped === source,
  traceEvents: events.length,
  optedInEvents: optedIn.length,
  collision,
  keptFirst: customElements.get('sb-prod-mode-probe') === First,
  warned: warnings.length,
};
`;

interface ModeProof {
  collision: string | { thrown: string };
  keptFirst: boolean;
  optedInEvents: number;
  processType: string;
  runtimeProduction: boolean;
  traceEvents: number;
  tracePassthrough: boolean;
  viteProd: boolean;
  warned: number;
}

async function bundle(mode: 'production' | 'development'): Promise<string> {
  const entryFile = join(mkdtempSync(join(tmpdir(), 'sb-env-')), 'entry.ts');
  writeFileSync(entryFile, entry);
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = mode;
  try {
    const result = await build({
      configFile: false,
      envFile: false,
      mode,
      logLevel: 'silent',
      root: here,
      build: {
        write: false,
        target: 'esnext',
        minify: false,
        rollupOptions: { input: entryFile },
      },
    });
    const outputs = (Array.isArray(result) ? result : [result]).flatMap((r) =>
      'output' in r ? r.output : []
    );
    const chunk = outputs.find((o) => o.type === 'chunk' && o.isEntry);
    if (chunk?.type !== 'chunk') throw new Error('vite produced no chunk');
    return chunk.code;
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  }
}

async function runInChromium(code: string): Promise<ModeProof> {
  const server: Server = createServer((req, res) => {
    if (req.url === '/probe.js') {
      res.setHeader('content-type', 'text/javascript');
      res.end(code);
    } else {
      res.setHeader('content-type', 'text/html');
      res.end('<!doctype html><script type="module" src="/probe.js"></script>');
    }
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const { port } = server.address() as AddressInfo;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.waitForFunction(() => 'modeProof' in globalThis);
    return (await page.evaluate(
      () => (globalThis as { modeProof?: unknown }).modeProof
    )) as ModeProof;
  } finally {
    await browser.close();
    server.close();
  }
}

describe('production browser bundle without a process global', () => {
  it('production bundle: probe is production, collision warns and keeps the first constructor', async () => {
    const code = await bundle('production');
    const proof = await runInChromium(code);
    expect(proof.viteProd).toBe(true);
    expect(proof.processType).toBe('undefined');
    expect(proof.runtimeProduction).toBe(true);
    expect(proof.collision).toBe('warn-and-continue');
    expect(proof.keptFirst).toBe(true);
    expect(proof.warned).toBeGreaterThan(0);
  }, 60_000);

  it('production bundle: default instrument is pass-through, traced emits nothing, opt-in still traces', async () => {
    const code = await bundle('production');
    const proof = await runInChromium(code);
    expect(proof.tracePassthrough).toBe(true);
    expect(proof.traceEvents).toBe(0);
    expect(proof.optedInEvents).toBeGreaterThan(0);
  }, 60_000);

  it('development bundle (control): fail-loud and default tracing stay on, no ReferenceError', async () => {
    const code = await bundle('development');
    const proof = await runInChromium(code);
    expect(proof.runtimeProduction).toBe(false);
    expect(proof.collision).toMatchObject({
      thrown: expect.stringContaining('already registered'),
    });
    expect(proof.tracePassthrough).toBe(false);
    expect(proof.traceEvents).toBe(2);
  }, 60_000);
});
