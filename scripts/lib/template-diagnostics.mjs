// template-diagnostics.mjs
//
// The fixtures and output parsers behind `create-statebloom-smoke`'s `template-diagnostics` step,
// which proves the create-statebloom scaffold's template diagnostics work in a real npm install
// outside this workspace, through both of its surfaces:
//
//   - the CLI: `lit-analyzer`, run by the scaffold's `npm run lint`, its CI surface;
//   - the editor: `ts-lit-plugin`, loaded from the scaffold's tsconfig.json into the project's own
//     TypeScript server, driven here over tsserver's stdio protocol, the same channel an editor uses.
//
// Why both, and why a fixture with known findings rather than "lint passed": the shipped templates
// contain nothing to report, so a green `npm run lint` is equally consistent with "the diagnostics
// work" and "the analyzer looked at nothing" (lit-analyzer silently drops a path it cannot resolve;
// see `pnpm run check:lit-analyzer`). Only a planted violation that must be reported, on the line it
// is on, under the rule that owns it, separates the two. The clean fixture is the other half: known
// custom elements, declared the way the scaffold's README teaches, must produce no findings. That is
// the "no unknown-tag noise" half of the contract, and a regression there would otherwise look
// exactly like a passing negative check.
//
// The editor half matters separately because it fails separately: the plugin runs inside tsserver,
// which the CLI never starts, and the TypeScript 7 package ships no tsserver at all, which is why the
// scaffold pins TypeScript 6.
//
// Kept free of I/O so the parsers can be unit-tested against real captured output
// (template-diagnostics.test.ts); create-statebloom-smoke.mjs owns the processes and files.

/** The scaffold-relative path of each fixture. All under `src/`, which the scaffold's tsconfig
 * `include`s; a file outside the project gets no plugin config in tsserver. */
export const FIXTURE_ELEMENT_PATH = 'src/diagnostics-fixture-element.ts';
export const FIXTURE_CLEAN_PATH = 'src/diagnostics-fixture-clean.ts';
export const FIXTURE_FINDINGS_PATH = 'src/diagnostics-fixture-findings.ts';

/** A custom element declared exactly as the scaffold README's "Declaring your elements" section
 * teaches: an interface naming its property and its event, on `HTMLElementTagNameMap`. Type-only:
 * the real module would also hold the `defineView` call, which the tools cannot see either way. */
const ELEMENT_SOURCE = `// Planted by create-statebloom-smoke; removed when the step ends.
/**
 * @fires {CustomEvent<number>} count-change - The count changed.
 */
export interface DiagnosticsFixtureElement extends HTMLElement {
  step: number;
}

declare global {
  interface HTMLElementTagNameMap {
    'sb-diagnostics-fixture': DiagnosticsFixtureElement;
  }
}
`;

const CLEAN_SOURCE = `// Planted by create-statebloom-smoke; removed when the step ends.
import { html } from '@statebloom/view';
import './hello-counter.js';
import './diagnostics-fixture-element.js';

export const clean = html\`
  <sb-hello-counter></sb-hello-counter>
  <sb-diagnostics-fixture .step=\${2} @count-change=\${(event: CustomEvent<number>) => event.detail}></sb-diagnostics-fixture>
  <button type="button" @click=\${() => undefined}>ok</button>
\`;
`;

/**
 * One template line per planted violation, each owned by exactly one rule. Lines are generated from
 * this table, so the expected line numbers cannot drift from the fixture text.
 *
 * `sb-hello-counter` is intentionally not imported by the findings fixture: the scaffold declares it
 * in src/hello-counter.ts, so using it here without importing that module is the missing-import case.
 */
export const FINDING_ROWS = Object.freeze([
  { rule: 'no-unknown-attribute', markup: '<input foo="bar" />' },
  { rule: 'no-incompatible-type-binding', markup: '<input .value=${42} />' },
  {
    rule: 'no-unknown-event',
    markup: '<button type="button" @clik=${() => undefined}>typo</button>',
  },
  { rule: 'no-unknown-tag-name', markup: '<sb-not-registered></sb-not-registered>' },
  { rule: 'no-missing-import', markup: '<sb-hello-counter></sb-hello-counter>' },
  {
    rule: 'no-unknown-property',
    markup: '<sb-diagnostics-fixture .stpe=${2}></sb-diagnostics-fixture>',
  },
  {
    rule: 'no-incompatible-type-binding',
    markup: "<sb-diagnostics-fixture .step=${'two'}></sb-diagnostics-fixture>",
  },
  {
    rule: 'no-unknown-event',
    markup: '<sb-diagnostics-fixture @count-chnage=${() => undefined}></sb-diagnostics-fixture>',
  },
]);

/** Build the findings fixture and the `{ file, line, rule }` list (1-based lines) it must produce. */
export function buildFindingsFixture() {
  const header = [
    '// Planted by create-statebloom-smoke; removed when the step ends.',
    "import { html } from '@statebloom/view';",
    "import './diagnostics-fixture-element.js';",
    '',
    'export const findings = html`',
  ];
  const expected = FINDING_ROWS.map((row, index) => ({
    file: FIXTURE_FINDINGS_PATH,
    line: header.length + index + 1,
    rule: row.rule,
  }));
  const lines = [...header, ...FINDING_ROWS.map((row) => `  ${row.markup}`), '`;', ''];
  return { source: lines.join('\n'), expected };
}

/** The fixtures for each phase. The clean phase plants the element and the clean template only; the
 * findings phase adds the findings template. Two phases, not one, because lit-analyzer handed a
 * single file still reports on the whole tsconfig program (the fallback `pnpm run check:lit-analyzer`
 * documents), so with the findings fixture present, no run is clean. */
export function cleanPhaseFiles() {
  return {
    [FIXTURE_ELEMENT_PATH]: ELEMENT_SOURCE,
    [FIXTURE_CLEAN_PATH]: CLEAN_SOURCE,
  };
}

export function findingsPhaseFiles() {
  return { [FIXTURE_FINDINGS_PATH]: buildFindingsFixture().source };
}

/** Every fixture file across both phases, keyed by its scaffold-relative path. */
export function fixtureFiles() {
  return { ...cleanPhaseFiles(), ...findingsPhaseFiles() };
}

// oxlint-disable-next-line no-control-regex -- matching the ANSI escape introducer is the point
const ANSI_PATTERN = /\u001b\[[0-9;]*m/g;

/**
 * Parse lit-analyzer's default (`--format code`) report into `{ file, line, rule }` findings. Each
 * file's block opens with its cwd-relative path; each finding is a message, then
 * `<line>:  <excerpt>`, then the rule id on a line of its own:
 *
 *     ./src/app.ts
 *
 *         Unknown attribute 'foo'. Did you mean 'form'?
 *         4:  const bad = html`<input foo="1" ...
 *         no-unknown-attribute
 *
 * The `--format list` alternative omits the rule id, which is the one field this check needs.
 * `file` is returned without the leading `./`, matching the fixture path constants above.
 */
export function parseLitAnalyzerCodeOutput(output) {
  const findings = [];
  let file = null;
  let pendingLine = null;
  for (const raw of output.replaceAll(ANSI_PATTERN, '').split('\n')) {
    const header = /^(\S+\.[cm]?tsx?)\s*$/.exec(raw);
    if (header) {
      file = header[1].replace(/^\.\//, '');
      pendingLine = null;
      continue;
    }
    const location = /^\s+(\d+):\s/.exec(raw);
    if (location) {
      pendingLine = Number(location[1]);
      continue;
    }
    const rule = /^\s+(no-[a-z-]+)\s*$/.exec(raw);
    if (rule && pendingLine !== null) {
      findings.push({ file, line: pendingLine, rule: rule[1] });
      pendingLine = null;
    }
  }
  return findings;
}

/** True when lit-analyzer printed its completion summary — "✓ Found 0 problems in 1 file" or
 * "✖ 8 problems in 1 file (…)". Its absence on a non-zero exit means the tool crashed rather than
 * reported (a `typescript` 7 package loaded by lit-analyzer crashes it in exactly that way). */
export function litAnalyzerCompleted(output) {
  return /\d+ problems? in \d+ files?/.test(output.replaceAll(ANSI_PATTERN, ''));
}

/**
 * Split tsserver's stdout into JSON messages. tsserver frames each one as
 * `Content-Length: <bytes>\r\n\r\n<json>`; returns the parsed messages plus any incomplete tail to
 * prepend to the next chunk.
 */
export function parseTsserverFrames(buffer) {
  const messages = [];
  let rest = buffer;
  for (;;) {
    const header = /Content-Length: (\d+)\r\n\r\n/.exec(rest);
    if (!header) break;
    const bodyStart = header.index + header[0].length;
    const length = Number(header[1]);
    const body = Buffer.from(rest.slice(bodyStart), 'utf8');
    if (body.length < length) break;
    messages.push(JSON.parse(body.subarray(0, length).toString('utf8')));
    rest = body.subarray(length).toString('utf8');
  }
  return { messages, rest };
}

/** The lit-plugin findings in a tsserver `semanticDiagnosticsSync` response body for `file`, as
 * `{ file, line, rule }`. ts-lit-plugin tags each diagnostic's `source` as `lit-plugin(<rule>)`;
 * TypeScript's own diagnostics carry no such source and are ignored. */
export function pluginFindingsFromDiagnostics(file, diagnostics) {
  const findings = [];
  for (const diagnostic of diagnostics) {
    const rule = /^lit-plugin\(([a-z-]+)\)$/.exec(diagnostic.source ?? '');
    if (rule) findings.push({ file, line: diagnostic.start.line, rule: rule[1] });
  }
  return findings;
}

const findingKey = (finding) => `${finding.file}:${finding.line}:${finding.rule}`;

/** Compare findings as multisets: what was expected and not reported, and what was reported and not
 * expected. Both empty means an exact match. */
export function compareFindings(actual, expected) {
  const remaining = new Map();
  for (const finding of expected) {
    const key = findingKey(finding);
    remaining.set(key, (remaining.get(key) ?? 0) + 1);
  }
  const unexpected = [];
  for (const finding of actual) {
    const key = findingKey(finding);
    const count = remaining.get(key) ?? 0;
    if (count > 0) remaining.set(key, count - 1);
    else unexpected.push(finding);
  }
  const missing = [];
  for (const finding of expected) {
    const key = findingKey(finding);
    const count = remaining.get(key) ?? 0;
    if (count > 0) {
      missing.push(finding);
      remaining.set(key, count - 1);
    }
  }
  return { missing, unexpected };
}
