#!/usr/bin/env node
// `statebloom-verify [--browser] [--root <dir>]`: see src/verify/cli.ts. A thin shim over the
// compiled module.
//
// Node reads `NODE_PATH` once at start-up, and the browser rung loads the app's Playwright and Vite
// into this process, so a start with it set (pnpm's bin shims set it) restarts Node without it.
import { spawnSync } from 'node:child_process';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const isNodePath = (key) => key.toUpperCase() === 'NODE_PATH';

if (Object.keys(process.env).some(isNodePath)) {
  const child = spawnSync(
    process.execPath,
    [...process.execArgv, fileURLToPath(import.meta.url), ...process.argv.slice(2)],
    {
      env: Object.fromEntries(Object.entries(process.env).filter(([key]) => !isNodePath(key))),
      stdio: 'inherit',
    }
  );
  if (child.error) process.stderr.write(`statebloom-verify: ${child.error.message}\n`);
  // `status` is null when a signal ended the child or it never started.
  process.exitCode = child.status ?? 1;
} else {
  const { runVerifyCli } = await import('../dist/verify/cli.js');
  process.exitCode = await runVerifyCli(process.argv.slice(2));
}
