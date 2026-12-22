// @vitest-environment node
// Node only: tests a command-line tool.
import { describe, expect, it } from 'vitest';
import { DIAGNOSTICS } from './diagnostic-registry.js';
import { type ExportRecord, runHelp } from './help-cli.js';

const EXPORTS: readonly ExportRecord[] = [
  {
    docs: 'https://docs.statebloom.dev/api/view/#signal',
    importPath: '@statebloom/view',
    kind: 'function',
    name: 'signal',
    signature: 'function signal<T>(initial: T): Signal<T>',
    summary: 'Creates a reactive cell.',
  },
  {
    docs: 'https://docs.statebloom.dev/api/view/#signalstate',
    importPath: '@statebloom/view',
    kind: 'type',
    name: 'SignalState',
    signature: 'type SignalState = number',
    summary: '',
  },
];

function run(argv: readonly string[], index: readonly ExportRecord[] | 'none' = EXPORTS) {
  const out: string[] = [];
  const err: string[] = [];
  const code = runHelp(
    argv,
    { err: (l) => err.push(l), out: (l) => out.push(l) },
    index === 'none' ? undefined : index
  );
  return { code, err: err.join('\n'), out: out.join('\n') };
}

describe('statebloom-help', () => {
  it('resolves a diagnostic code to its rewrite and docs link', () => {
    const result = run(['SB201']);
    expect(result.code).toBe(0);
    expect(result.out).toContain('Bare signal read in a template interpolation');
    expect(result.out).toContain('Write ${count()} instead of ${count}');
    expect(result.out).toContain('https://docs.statebloom.dev/diagnostics/#bare-signal-read');
  });

  it('resolves every registered code, without an export index', () => {
    for (const entry of DIAGNOSTICS) {
      const result = run([entry.code.toLowerCase()], 'none');
      expect(result.code, entry.code).toBe(0);
      expect(result.out).toContain(entry.url);
    }
  });

  it('resolves an export to its kind, signature, import path and docs link', () => {
    const result = run(['signal']);
    expect(result.code).toBe(0);
    expect(result.out).toContain('signal  (function, from @statebloom/view)');
    expect(result.out).toContain('Creates a reactive cell.');
    expect(result.out).toContain('function signal<T>(initial: T): Signal<T>');
    expect(result.out).toContain('https://docs.statebloom.dev/api/view/#signal');
    expect(result.out).not.toContain('SignalState');
  });

  it('falls back to a case-insensitive export match', () => {
    expect(run(['SIGNALSTATE']).out).toContain('SignalState  (type');
  });

  it('exits non-zero on an unknown name, with a hint and close matches', () => {
    const result = run(['signl']);
    expect(result.code).toBe(1);
    expect(result.out).toBe('');
    expect(result.err).toContain('no diagnostic code or export named "signl"');
    expect(result.err).toContain('Did you mean: signal?');
    expect(result.err).toContain('statebloom-help --list');
  });

  it('resolves a concept word to the exports whose description mentions it', () => {
    const roving: ExportRecord = {
      docs: 'https://docs.statebloom.dev/api/view/#rovingtabindexcontroller',
      importPath: '@statebloom/view',
      kind: 'class',
      name: 'RovingTabindexController',
      signature: 'class RovingTabindexController',
      summary: 'Manages roving-tabindex focus (arrow-key navigation) over items as a listbox.',
    };
    const result = run(['listbox'], [...EXPORTS, roving]);
    expect(result.code).toBe(0);
    expect(result.out).toContain('RovingTabindexController  (class, from @statebloom/view)');
    expect(result.out).not.toContain('signal  (function');
  });

  it('says so when an export is asked for but the install has no index', () => {
    const result = run(['signal'], 'none');
    expect(result.code).toBe(1);
    expect(result.err).toContain('help-exports.json');
  });

  it('lists every code, and shows usage with exit 2 when called without a name', () => {
    const list = run(['--list']);
    expect(list.code).toBe(0);
    expect(list.out.split('\n')).toHaveLength(DIAGNOSTICS.length);
    const bare = run([]);
    expect(bare.code).toBe(2);
    expect(bare.err).toContain('Usage: statebloom-help');
    expect(run(['--help']).code).toBe(0);
  });
});
