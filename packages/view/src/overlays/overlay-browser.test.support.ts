// Test-only helper for the overlay `*.browser.test.ts` files: bundles an entry script with Vite and
// serves it, in a page with no stylesheet, from a loopback origin. The `.test.` in the name keeps the
// compiled file out of the published package, and the name does not match Vitest's `*.test.ts`
// include.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const here = dirname(fileURLToPath(import.meta.url));

/** A served fixture page: open `url`, then `close()` the server when the file is done. */
export interface FixtureServer {
  close: () => void;
  url: string;
}

/** The absolute path of a module beside this file, for an entry script to import. */
export function overlaySource(file: string): string {
  return JSON.stringify(join(here, file));
}

/** Bundles `entry` (module source) and serves it as the only script of `body`'s page. The entry
 * sets `window.ready = true` once it has run. */
export async function serveFixture(entry: string, body = ''): Promise<FixtureServer> {
  const entryFile = join(mkdtempSync(join(tmpdir(), 'sb-overlay-fixture-')), 'entry.ts');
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
  const code = chunk.code;
  const page = `<!doctype html><meta charset="utf-8"><title>overlay fixture</title>
<script type="module" src="/bundle.js"></script>${body}`;
  const server = createServer((req, res) => {
    if (req.url === '/bundle.js') {
      res.setHeader('content-type', 'text/javascript');
      res.end(code);
    } else {
      res.setHeader('content-type', 'text/html');
      res.end(page);
    }
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const { port } = server.address() as AddressInfo;
  return { close: () => server.close(), url: `http://127.0.0.1:${String(port)}/` };
}
