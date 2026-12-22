// @vitest-environment node
// Node only: reads `package.json` through `node:fs`.
// Duplicate-runtime-copy diagnostic.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { RUNTIME_VERSION, recordRuntimeCopy } from './duplicate-runtime-check.js';

describe('recordRuntimeCopy', () => {
  it('warns exactly once, naming both versions, when a second copy loads', () => {
    const ledger = {};
    const warn = vi.fn();
    expect(recordRuntimeCopy('0.1.0', ledger, warn)).toBeUndefined();
    expect(warn).not.toHaveBeenCalled();
    const message = recordRuntimeCopy('0.1.1', ledger, warn);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(message);
    expect(message?.startsWith('[SB103] ')).toBe(true);
    expect(message).toContain('0.1.0');
    expect(message).toContain('0.1.1');
    expect(message).toContain('https://docs.statebloom.dev/diagnostics/#duplicate-runtime-copies');
    recordRuntimeCopy('0.1.2', ledger, warn); // a third copy does not repeat the warning
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('RUNTIME_VERSION matches package.json', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const pkg = JSON.parse(readFileSync(join(here, '..', 'package.json'), 'utf8')) as {
      version: string;
    };
    expect(RUNTIME_VERSION).toBe(pkg.version);
  });
});
