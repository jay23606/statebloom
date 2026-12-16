// The dependency-audit guard: how it reads `pnpm audit --json` and `npm audit --json` reports, and
// which advisories fail. The audits themselves are not run; the reports are fixtures with the shape
// each tool prints.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import {
  advisoriesFromNpm,
  advisoriesFromPnpm,
  evaluate,
  parseExceptions,
} from './dependency-audit.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), 'statebloom-audit-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

const HIGH = 'GHSA-cfgh-jmpq-rvwx';
const MODERATE = 'GHSA-2345-6789-cfgh';

const pnpmReport = {
  advisories: {
    '1': {
      id: 1,
      github_advisory_id: HIGH,
      module_name: 'lodash',
      severity: 'high',
      title: 'Command Injection in lodash',
      url: `https://github.com/advisories/${HIGH}`,
    },
    '2': {
      id: 2,
      github_advisory_id: MODERATE,
      module_name: 'minimist',
      severity: 'moderate',
      title: 'Prototype pollution',
      url: `https://github.com/advisories/${MODERATE}`,
    },
  },
};

// `rolldown-vite` is vulnerable only through `vite`, so its `via` is a name, not an advisory.
const npmReport = {
  vulnerabilities: {
    vite: {
      via: [
        {
          source: 1_253_288,
          name: 'vite',
          title: 'Network-exposed development server permits remote code execution',
          url: `https://github.com/advisories/${HIGH}`,
          severity: 'critical',
        },
      ],
    },
    'rolldown-vite': { via: ['vite'] },
    astro: {
      via: [
        {
          source: 1_253_288,
          name: 'vite',
          title: 'Network-exposed development server permits remote code execution',
          url: `https://github.com/advisories/${HIGH}`,
          severity: 'critical',
        },
      ],
    },
  },
};

describe('reading an audit report', () => {
  it('takes the GHSA id, package, severity and title from pnpm audit', () => {
    expect(advisoriesFromPnpm(pnpmReport)[0]).toEqual({
      id: HIGH,
      name: 'lodash',
      severity: 'high',
      title: 'Command Injection in lodash',
      url: `https://github.com/advisories/${HIGH}`,
    });
  });

  it('lists an npm advisory once however many packages it reaches, and skips package-name via entries', () => {
    const advisories = advisoriesFromNpm(npmReport);
    expect(advisories.map((a) => a.id)).toEqual([HIGH]);
    expect(advisories[0]?.severity).toBe('critical');
  });

  it('rejects an error response instead of reading it as no advisories', () => {
    expect(() => advisoriesFromPnpm({ error: { code: 'ERR_PNPM_AUDIT_BAD_RESPONSE' } })).toThrow();
    expect(() => advisoriesFromNpm({ error: { code: 'ENOAUDIT' } })).toThrow();
  });
});

describe('the exception ledger', () => {
  const opts = { ledger: 'exceptions.tsv', today: '2026-12-16' };
  const row = (...fields: string[]) => fields.join('\t');

  it('accepts a dated row with a reason and ignores comments and blank lines', () => {
    const text = `# header\n\n${row(HIGH, 'site', '2027-01-31', 'No patched release yet.')}\n`;
    expect(parseExceptions(text, opts)).toEqual({
      failures: [],
      exceptions: [
        { id: HIGH, project: 'site', expiry: '2027-01-31', reason: 'No patched release yet.' },
      ],
    });
  });

  it('fails a row past its expiry, naming the advisory', () => {
    const { failures, exceptions } = parseExceptions(
      row(HIGH, 'site', '2026-12-15', 'No patched release yet.'),
      opts
    );
    expect(exceptions).toEqual([]);
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain(HIGH);
    expect(failures[0]).toContain('expired on 2026-12-15');
  });

  it('keeps a row valid through its expiry day', () => {
    const { failures } = parseExceptions(row(HIGH, 'site', '2026-12-16', 'Blocked.'), opts);
    expect(failures).toEqual([]);
  });

  it.each([
    ['a missing reason', row(HIGH, 'site', '2027-01-31')],
    ['an id that is not a GHSA id', row('CVE-2026-0001', 'site', '2027-01-31', 'Blocked.')],
    ['an unknown project', row(HIGH, 'docs', '2027-01-31', 'Blocked.')],
    ['an impossible date', row(HIGH, 'site', '2027-02-30', 'Blocked.')],
    [
      'a repeated advisory and project',
      `${row(HIGH, 'site', '2027-01-31', 'Blocked.')}\n${row(HIGH, 'site', '2027-02-01', 'Blocked.')}`,
    ],
  ])('fails %s', (_what, text) => {
    expect(parseExceptions(text, opts).failures).toHaveLength(1);
  });
});

describe('which advisories fail', () => {
  const advisories = advisoriesFromPnpm(pnpmReport);
  const exception = { id: HIGH, project: 'workspace', expiry: '2027-01-31', reason: 'Blocked.' };

  it('fails at and above the level, and not below it', () => {
    expect(
      evaluate({ advisories, exceptions: [], project: 'workspace', level: 'high' }).failures.map(
        (a) => a.id
      )
    ).toEqual([HIGH]);
    expect(
      evaluate({ advisories, exceptions: [], project: 'workspace', level: 'moderate' }).failures
    ).toHaveLength(2);
    expect(
      evaluate({ advisories, exceptions: [], project: 'workspace', level: 'critical' }).failures
    ).toEqual([]);
  });

  it('lets an exception cover its advisory in its own project only', () => {
    const own = evaluate({
      advisories,
      exceptions: [exception],
      project: 'workspace',
      level: 'high',
    });
    expect(own.failures).toEqual([]);
    expect(own.excepted.map((a) => a.id)).toEqual([HIGH]);
    const other = evaluate({ advisories, exceptions: [exception], project: 'site', level: 'high' });
    expect(other.failures.map((a) => a.id)).toEqual([HIGH]);
  });

  it('fails an advisory whose severity it does not recognise', () => {
    const odd = [{ id: HIGH, name: 'x', severity: 'severe', title: 't', url: 'u' }];
    expect(
      evaluate({ advisories: odd, exceptions: [], project: 'site', level: 'critical' }).failures
    ).toHaveLength(1);
  });
});

describe('the guard process', () => {
  function run(project: string, report: object, ledger: string) {
    const reportFile = join(scratch, 'report.json');
    const ledgerFile = join(scratch, 'exceptions.tsv');
    writeFileSync(reportFile, JSON.stringify(report));
    writeFileSync(ledgerFile, ledger);
    const result = spawnSync(
      process.execPath,
      [
        join(HERE, 'dependency-audit.mjs'),
        '--project',
        project,
        '--report',
        reportFile,
        '--ledger',
        ledgerFile,
        '--today',
        '2026-12-16',
      ],
      { encoding: 'utf8' }
    );
    return { status: result.status, out: `${result.stdout}${result.stderr}` };
  }

  it('fails on a high advisory with no exception, and passes once an unexpired one covers it', () => {
    const failing = run('workspace', pnpmReport, '# none\n');
    expect(failing.status).toBe(1);
    expect(failing.out).toContain(HIGH);
    const covered = run(
      'workspace',
      pnpmReport,
      `${HIGH}\tworkspace\t2027-01-31\tNo patched release yet.\n`
    );
    expect(covered.status).toBe(0);
    expect(covered.out).toContain('excepted until 2027-01-31');
  });

  it('fails when the covering exception has expired', () => {
    const expired = run(
      'workspace',
      pnpmReport,
      `${HIGH}\tworkspace\t2026-12-01\tNo patched release yet.\n`
    );
    expect(expired.status).toBe(1);
    expect(expired.out).toContain('expired on 2026-12-01');
  });

  it('exits 2 on a report that is an error response', () => {
    expect(run('site', { error: { code: 'ENOAUDIT' } }, '# none\n').status).toBe(2);
  });
});
