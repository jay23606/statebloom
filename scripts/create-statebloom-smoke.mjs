#!/usr/bin/env node
// Local-pack smoke test for create-statebloom: packs every StateBloom package the scaffold reaches
// (`PACKAGES` below), scaffolds a project with the real `create-statebloom` code path, installs the
// tarballs into it the way an external consumer would, and checks that the project builds, lints,
// tests and runs. It is the only place the shipped template's own tests are executed.
//
// Usage: `pnpm smoke:create-statebloom` (or `node scripts/create-statebloom-smoke.mjs`). On demand
// only; the recipe's comment says why it is not in a gate. Needs pnpm, curl and the root
// devDependency `@playwright/test` with Chromium installed (this script does not install browsers).
// Exit: 0 when every step passes and the scratch directory is removed; 1 on the first failing step,
// which is named, with the scratch directory kept. Both end with a greppable `{"verdict": ...}` line.
//
// Steps: build -> pack -> scaffold -> pin-tarballs -> install -> strict-layout -> typecheck -> lint
// -> template-diagnostics -> test -> verify -> build-template -> verify-no-hmr -> boot -> hmr-browser.
//
// Rules:
//   - `pnpm pack`, not `npm pack`: only pnpm rewrites the `workspace:*` internal deps of
//     `@statebloom/local-first` and `@statebloom/observe` to installable pinned versions.
//   - Lint runs against `statebloom-lint-preset`'s compiled `dist/oxlint/preset.js`. Node refuses to
//     strip types under a `node_modules` path, so a raw `.ts` preset works only inside this monorepo.
//   - Strict install: pnpm's isolated layout, the scaffold's package.json exactly as shipped, and the
//     tarballs reached only through `overrides` in a scratch pnpm-workspace.yaml
//     (pinTarballsViaOverrides), which redirect names and never add one. An undeclared import in the
//     template must fail here.
//   - Release-age cooldown: the install applies this repository's `minimumReleaseAge` and
//     `minimumReleaseAgeExclude` (pnpm-workspace.yaml, through `pnpmReleaseAgeSettings`), strict.
//     The scaffold's ranges resolve fresh, so each gets the newest in-range version at least that
//     old; a range with none fails the install naming the package.
//   - hmr-browser edits hello-counter.ts on disk and requires a Vite `update` (no `full-reload`),
//     the edited markup on screen, and the count from before the edit.
//   - verify runs the scaffold's `npm run verify` (statebloom-verify) green, with and without
//     --browser, then plants one mistake per rung and requires that rung to fail with its fix.
//     --browser finds Playwright, Vite and axe-core only in `node_modules` directories from the app's
//     directory up (never through NODE_PATH or global folders). The scaffold ships no Playwright by
//     design, so the step first requires `--browser` to report it missing, even with this
//     repository's copy on NODE_PATH, then links this repository's installed `@playwright/test`
//     into the app's `node_modules` (the one whose Chromium build this machine has; a registry
//     install could want a build that is not downloaded). No smoke step passes NODE_PATH otherwise.
import { chromium } from '@playwright/test';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, realpathSync, symlinkSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import { sweepPreservedScratchDirs } from './lib/scratch-dir-retention.mjs';
import { pnpmReleaseAgeSettings } from './lib/statebloom-publish.mjs';
import {
  buildFindingsFixture,
  cleanPhaseFiles,
  compareFindings,
  FIXTURE_CLEAN_PATH,
  FIXTURE_FINDINGS_PATH,
  findingsPhaseFiles,
  litAnalyzerCompleted,
  parseLitAnalyzerCodeOutput,
  parseTsserverFrames,
  pluginFindingsFromDiagnostics,
} from './lib/template-diagnostics.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const repoRoot = join(__dirname, '..');

// The internal packages the scaffold's install can reach: the template's declared @statebloom/* and
// statebloom-lint-preset dependencies plus their workspace-internal dependencies
// (@statebloom/boundaries and @statebloom/observe, through @statebloom/local-first and
// @statebloom/view). Build order matters: each package's tsconfig `references` only its own
// upstream deps, and `build` is plain `tsc` (not `tsc -b`), so a dependency's dist/ must exist
// before its dependents type-check against it. This list is in topological order (core ->
// boundaries -> observe -> view -> local-first); statebloom-lint-preset has no internal deps but
// has its own build (it compiles oxlint/preset.ts to dist/oxlint/preset.js; see the header).
// @statebloom/devtools is not listed: the template neither declares nor reaches it.
const PACKAGES = [
  { name: '@statebloom/core', build: true },
  { name: '@statebloom/boundaries', build: true },
  { name: '@statebloom/observe', build: true },
  { name: '@statebloom/view', build: true },
  { name: '@statebloom/local-first', build: true },
  { name: 'statebloom-lint-preset', build: true },
  // @statebloom/vite-hmr: the versioned Vite plugin behind state-preserving defineView HMR. A
  // devDependency: `apply: 'serve'` means it never runs in a production build. Its only internal
  // reference is a peer on @statebloom/view, satisfied by the scaffold's own dependency, so its
  // build order relative to it does not matter.
  { name: '@statebloom/vite-hmr', build: true },
  // @statebloom/testing: the adopter-facing component testing kit (registry-safe fresh tags,
  // fixture mount/cleanup, connect/disconnect/reconnect, an opt-in DOM-shims setup entry). A
  // devDependency, never in a production build, with no @statebloom/* dependency of its own. The
  // scaffold's component test (hello-counter.test.ts) imports it directly, which proves the
  // template's `"@statebloom/testing": "^0.1.0"` devDependency resolves and works outside the
  // monorepo.
  { name: '@statebloom/testing', build: true },
];

const DEV_SERVER_READY_TIMEOUT_MS = 60_000;

/** Run a command, streaming its output live (for steps whose full output must be inspectable). */
function runInherit(cmd, args, cwd) {
  const result = spawnSync(cmd, args, { cwd, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${cmd} ${args.join(' ')} (cwd=${cwd}) exited with code ${result.status}`);
  }
}

/** Run a command, capturing stdout (for steps whose output we need to parse) while still printing it. */
function runCapture(cmd, args, cwd) {
  const result = spawnSync(cmd, args, { cwd, encoding: 'utf8' });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${cmd} ${args.join(' ')} (cwd=${cwd}) exited with code ${result.status}`);
  }
  return result.stdout ?? '';
}

async function buildPackages() {
  for (const pkg of PACKAGES) {
    if (!pkg.build) continue;
    console.log(`\n[build] ${pkg.name}`);
    runInherit('pnpm', ['--filter', pkg.name, 'run', 'build'], repoRoot);
  }
  // create-statebloom's `bin/` is gitignored build output: build it so the scaffold step runs the
  // CLI compiled from the current source.
  console.log('\n[build] create-statebloom');
  runInherit('pnpm', ['--filter', 'create-statebloom', 'run', 'build'], repoRoot);
}

async function packPackages(tarballDir) {
  const tarballPaths = {};
  for (const pkg of PACKAGES) {
    console.log(`\n[pack] ${pkg.name}`);
    const output = runCapture(
      'pnpm',
      ['--filter', pkg.name, 'pack', '--pack-destination', tarballDir],
      repoRoot
    );
    const lines = output
      .trim()
      .split('\n')
      .filter((line) => line.trim().length > 0);
    const tarballPath = lines.at(-1)?.trim();
    if (!tarballPath || !tarballPath.endsWith('.tgz')) {
      throw new Error(
        `could not parse tarball path for ${pkg.name} from pnpm pack output:\n${output}`
      );
    }
    tarballPaths[pkg.name] = tarballPath;
  }
  return tarballPaths;
}

async function scaffoldProject(projectDir) {
  console.log(
    `\n[scaffold] node packages/create-statebloom/bin/create-statebloom.mjs ${projectDir}`
  );
  runInherit(
    'node',
    [join(repoRoot, 'packages/create-statebloom/bin/create-statebloom.mjs'), projectDir],
    repoRoot
  );
}

/** Package managers launch the bin through a `node_modules/.bin` symlink, which Node does not
 *  realpath in argv[1]; scaffold once that way and require the output to exist. */
async function scaffoldViaBinSymlink(scratchRoot) {
  const binDir = join(scratchRoot, 'symlink-launch', 'node_modules', '.bin');
  await mkdir(binDir, { recursive: true });
  const link = join(binDir, 'create-statebloom');
  symlinkSync(join(repoRoot, 'packages/create-statebloom/bin/create-statebloom.mjs'), link);
  const target = join(scratchRoot, 'symlink-launch', 'app');
  console.log(`\n[scaffold-symlink] node ${link} ${target}`);
  runInherit('node', [link, target], repoRoot);
  if (!existsSync(join(target, 'package.json'))) {
    throw new Error(`scaffold through the .bin symlink produced nothing at ${target}`);
  }
}

/**
 * Point the internal package names at the freshly packed tarballs without touching the
 * scaffold's package.json. None of these packages is on a registry, so the install needs a redirect;
 * a pnpm `overrides` entry is one that only applies where the graph already asks for the name (the
 * template's own declarations, or @statebloom/local-first's and @statebloom/view's dependencies on
 * @statebloom/boundaries/@statebloom/observe/@statebloom/core). The layout is pinned to pnpm's
 * defaults explicitly (isolated, no shameful hoisting) so a user-level pnpm config cannot loosen it.
 * The values are JSON strings, which YAML reads verbatim. The lines are appended to the scaffold's
 * own pnpm-workspace.yaml, so its settings (`allowBuilds` for @ast-grep/cli's install script) are
 * installed with exactly as an adopter gets them.
 *
 * The same file carries the repository's release-age cooldown (`pnpmReleaseAgeSettings`, read from
 * this repository's pnpm-workspace.yaml). The scaffold's own ranges resolve fresh here, so pnpm
 * installs the newest in-range version at least `minimumReleaseAge` old, and fails the install
 * with `ERR_PNPM_NO_MATURE_MATCHING_VERSION` naming the package when no in-range version is. That
 * covers every transitive dependency too, and holds under pnpm 10 and 11, which the smoke may run
 * under depending on the machine.
 */
async function pinTarballsViaOverrides(projectDir, tarballPaths) {
  const overrides = PACKAGES.map(
    ({ name }) => `  ${JSON.stringify(name)}: ${JSON.stringify(`file:${tarballPaths[name]}`)}`
  );
  const workspaceYamlPath = join(projectDir, 'pnpm-workspace.yaml');
  const scaffolded = await readFile(workspaceYamlPath, 'utf8');
  const repoWorkspaceYaml = await readFile(join(repoRoot, 'pnpm-workspace.yaml'), 'utf8');
  const workspaceYaml = [
    scaffolded.trimEnd(),
    '',
    '# Appended by scripts/create-statebloom-smoke.mjs: packed tarballs stand in for the registry.',
    'nodeLinker: isolated',
    'shamefullyHoist: false',
    "# This repository's release-age cooldown (pnpm-workspace.yaml), applied to the registry installs.",
    ...pnpmReleaseAgeSettings(repoWorkspaceYaml),
    'overrides:',
    ...overrides,
    '',
  ].join('\n');
  await writeFile(workspaceYamlPath, workspaceYaml, 'utf8');
  console.log(`\n[pin-tarballs] wrote ${workspaceYamlPath}:\n${workspaceYaml}`);
}

/**
 * Prove the install is strict. Every internal package the template declares must be linked at
 * the project root, and every packed package it does not declare (reached only transitively) must
 * be absent there. That is what makes an undeclared `@statebloom/*` import in the template fail the
 * typecheck/build/test steps that follow instead of resolving through hoisting.
 */
async function assertStrictLayout(projectDir) {
  const pkgJson = JSON.parse(await readFile(join(projectDir, 'package.json'), 'utf8'));
  const declared = new Set([
    ...Object.keys(pkgJson.dependencies ?? {}),
    ...Object.keys(pkgJson.devDependencies ?? {}),
  ]);
  const problems = [];
  const undeclared = [];
  for (const { name } of PACKAGES) {
    const linked = existsSync(join(projectDir, 'node_modules', name));
    if (declared.has(name)) {
      if (!linked) problems.push(`${name} is declared but not linked at node_modules/${name}`);
    } else {
      undeclared.push(name);
      if (linked)
        problems.push(`${name} is NOT declared but is resolvable at node_modules/${name}`);
    }
  }
  if (problems.length > 0) {
    throw new Error(`install layout is not strict:\n${problems.join('\n')}`);
  }
  console.log(
    `\n[strict-layout] declared internal packages linked; undeclared ones not resolvable from the ` +
      `project root: ${undeclared.join(', ')}`
  );
}

// The edit hmr-browser makes to the scaffold's counter, and the text it must then render. The
// template literal is matched verbatim so a template change that drops it fails here.
const HELLO_COUNTER_TEMPLATE_BEFORE = 'count is ${count()}';
const HELLO_COUNTER_TEMPLATE_AFTER = 'clicked ${count()} times (hot)';
const HMR_UPDATE_TIMEOUT_MS = 20_000;

/** Read the trimmed text of `<sb-hello-counter>`'s button, light or shadow DOM. */
function counterButtonText(page) {
  return page.evaluate(() => {
    const host = globalThis.document.querySelector('sb-hello-counter');
    const button = (host?.shadowRoot ?? host)?.querySelector('button');
    return button?.textContent?.trim() ?? null;
  });
}

async function waitForCounterText(page, expected, timeout) {
  const deadline = Date.now() + timeout;
  let actual = await counterButtonText(page);
  while (actual !== expected) {
    if (Date.now() > deadline) {
      throw new Error(
        `<sb-hello-counter> button shows ${JSON.stringify(actual)}, expected ` +
          `${JSON.stringify(expected)} within ${timeout}ms`
      );
    }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 100));
    actual = await counterButtonText(page);
  }
}

/**
 * The browser-level proof of state-preserving HMR. Loads the running dev server in headless
 * Chromium, records every Vite HMR message the page receives and every page load, clicks the counter
 * to 2, then rewrites hello-counter.ts's template on disk. Passes only when the page shows the edited
 * markup with the count still at 2, received an `update` and no `full-reload`, never reloaded (one
 * load, and a window marker set before the edit survives), and the hot-swapped handler still
 * increments the preserved count. The original file is restored afterwards.
 */
async function hmrBrowserCheck(projectDir, url) {
  const counterPath = join(projectDir, 'src/hello-counter.ts');
  const original = await readFile(counterPath, 'utf8');
  if (!original.includes(HELLO_COUNTER_TEMPLATE_BEFORE)) {
    throw new Error(
      `${counterPath} does not contain ${HELLO_COUNTER_TEMPLATE_BEFORE}; update the ` +
        'hmr-browser step to the template it now renders'
    );
  }
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const hmrMessages = [];
    const pageErrors = [];
    let loads = 0;
    page.on('websocket', (socket) => {
      socket.on('framereceived', ({ payload }) => {
        try {
          const message = JSON.parse(String(payload));
          if (typeof message?.type === 'string') hmrMessages.push(message);
        } catch {
          // not a Vite HMR JSON frame
        }
      });
    });
    page.on('load', () => {
      loads += 1;
    });
    page.on('pageerror', (error) => pageErrors.push(String(error)));

    await page.goto(url, { waitUntil: 'load' });
    await waitForCounterText(page, 'count is 0', 10_000);
    const connectDeadline = Date.now() + 10_000;
    while (!hmrMessages.some((message) => message.type === 'connected')) {
      if (Date.now() > connectDeadline) throw new Error('the Vite HMR client never connected');
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 100));
    }

    const button = page.locator('sb-hello-counter button');
    await button.click();
    await button.click();
    await waitForCounterText(page, 'count is 2', 5000);
    await page.evaluate(() => {
      globalThis.__statebloomSmokeMarker = 'set-before-edit';
    });

    await writeFile(
      counterPath,
      original.replace(HELLO_COUNTER_TEMPLATE_BEFORE, HELLO_COUNTER_TEMPLATE_AFTER),
      'utf8'
    );
    console.log(`[hmr-browser] edited ${counterPath}: "count is" -> "clicked … times (hot)"`);
    await waitForCounterText(page, 'clicked 2 times (hot)', HMR_UPDATE_TIMEOUT_MS);

    const types = hmrMessages.map((message) => message.type);
    const updatedPaths = hmrMessages
      .filter((message) => message.type === 'update')
      .flatMap((message) => message.updates ?? [])
      .map((update) => `${update.path} (accepts ${update.acceptedPath})`);
    const marker = await page.evaluate(() => globalThis.__statebloomSmokeMarker);
    const failures = [];
    if (!types.includes('update')) failures.push('no Vite `update` message was received');
    if (types.includes('full-reload')) failures.push('Vite sent `full-reload`');
    if (loads !== 1) failures.push(`the page loaded ${loads} times, expected 1`);
    if (marker !== 'set-before-edit')
      failures.push('the window marker set before the edit is gone');
    if (pageErrors.length > 0) failures.push(`page errors: ${pageErrors.join(' | ')}`);
    if (failures.length > 0) {
      throw new Error(
        `HMR was not state-preserving: ${failures.join('; ')}. HMR messages: ` +
          JSON.stringify(types)
      );
    }

    await button.click();
    await waitForCounterText(page, 'clicked 3 times (hot)', 5000);
    console.log(
      `[hmr-browser] HMR messages ${JSON.stringify(types)}; updates ${JSON.stringify(updatedPaths)}; ` +
        `page loads ${loads}; rendered "clicked 2 times (hot)" with the count kept, then ` +
        '"clicked 3 times (hot)" after one more click'
    );
  } finally {
    await browser.close();
    await writeFile(counterPath, original, 'utf8');
  }
}

/**
 * Boots `pnpm run dev --host --port 0` (port 0 = OS-assigned free port), parses the bound URL out
 * of Vite's stdout (never assumed or hardcoded), curls it, runs `whileRunning(url)` against the
 * live server, then kills the exact PID `spawn` returned for this process group. It never kills by
 * `pkill -f` pattern: a pattern-matched kill inside a just-invoked script can match its own
 * wrapping shell process, which then looks like the target process failing.
 */
async function bootCheck(projectDir, whileRunning) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn('pnpm', ['run', 'dev', '--host', '--port', '0'], {
      cwd: projectDir,
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true, // own process group, so cleanup can kill Vite's child too, still by exact pid
    });

    let stdoutBuf = '';
    let settled = false;

    const killProcessGroup = () => {
      if (child.pid === undefined) return;
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        // already dead
      }
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      killProcessGroup();
      reject(
        new Error(
          `dev server did not print a "Local:" URL within ${DEV_SERVER_READY_TIMEOUT_MS}ms. stdout so far:\n${stdoutBuf}`
        )
      );
    }, DEV_SERVER_READY_TIMEOUT_MS);

    child.stdout.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      stdoutBuf += text;
      process.stdout.write(`[dev] ${text}`);
      if (settled) return;

      // Vite colours its banner when `CI` is set, putting escape sequences inside the URL itself.
      const match = stripVTControlCharacters(stdoutBuf).match(/Local:\s+(https?:\/\/\S+)/);
      if (!match) return;
      settled = true;
      clearTimeout(timer);
      const url = match[1];

      (async () => {
        try {
          const httpCode = execFileSync(
            'curl',
            ['-sS', '-o', '/dev/null', '-w', '%{http_code}', url],
            { encoding: 'utf8' }
          ).trim();
          console.log(`\n[boot] curl ${url} -> HTTP ${httpCode}`);
          if (httpCode !== '200') {
            throw new Error(`curl ${url} returned HTTP ${httpCode}, expected 200`);
          }
          await whileRunning(url);
          resolvePromise();
        } catch (error) {
          reject(error);
        } finally {
          killProcessGroup();
        }
      })();
    });

    child.stderr.on('data', (chunk) => {
      process.stderr.write(`[dev:stderr] ${chunk.toString('utf8')}`);
    });

    child.on('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });

    child.on('exit', (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(
        new Error(
          `dev server exited early (code=${code}, signal=${signal}) before printing a "Local:" URL. stdout so far:\n${stdoutBuf}`
        )
      );
    });
  });
}

/**
 * Grep the scaffolded project's production build output for the HMR plugin's injection markers.
 * `apply: 'serve'` is the mechanism @statebloom/vite-hmr relies on to keep HMR out of production
 * (the plugin's `transform` hook never runs during `vite build`); this is the end-to-end proof of
 * that against the built artifact, complementing @statebloom/vite-hmr's own unit assertion on the
 * returned `Plugin` object's `apply` field (`packages/vite-hmr/src/vite-statebloom-hmr.test.ts`).
 */
async function verifyProductionBuildHasNoHmr(projectDir) {
  const distDir = join(projectDir, 'dist');
  const markers = [
    '__statebloomInstallHmr',
    'acceptDefineViewHotReload',
    'installDefineViewHotReload',
  ];
  const offenders = [];

  async function walk(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
        continue;
      }
      if (!/\.([mc]?js)$/.test(entry.name)) continue;
      const content = await readFile(fullPath, 'utf8');
      for (const marker of markers) {
        if (content.includes(marker)) offenders.push(`${fullPath} contains "${marker}"`);
      }
    }
  }

  await walk(distDir);
  if (offenders.length > 0) {
    throw new Error(
      `production build under ${distDir} contains HMR injection markers:\n` + offenders.join('\n')
    );
  }
  console.log(`\n[verify-no-hmr] ${distDir} — no HMR injection markers found`);
}

/** Run the scaffold's own lit-analyzer over `src/` exactly as its `pnpm run lint` does, capturing the
 * report. Never throws on a non-zero exit; the caller decides what the exit means. */
function runLitAnalyzer(projectDir) {
  const result = spawnSync('pnpm', ['exec', 'lit-analyzer', '--noColor', 'src'], {
    cwd: projectDir,
    encoding: 'utf8',
  });
  if (result.error) throw result.error;
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  process.stdout.write(output);
  if (!litAnalyzerCompleted(output)) {
    throw new Error(
      `lit-analyzer exited ${result.status} without its "N problems in N files" summary — the tool ` +
        'crashed rather than reported. If the output names ScriptTarget or a missing export, it ' +
        "loaded a TypeScript 7 `typescript` package: check the template's typescript pin."
    );
  }
  return { status: result.status, findings: parseLitAnalyzerCodeOutput(output) };
}

/**
 * The editor half: start the scaffolded project's own TypeScript server (the process an editor
 * using the workspace TypeScript version starts), open each file, and collect the diagnostics
 * ts-lit-plugin contributes. tsserver loads tsconfig.json plugins only into a project it opens, so
 * this is the way to prove the plugin entry the scaffold ships loads and reports.
 */
async function collectEditorPluginFindings(projectDir, relativePaths) {
  const tsserverPath = join(projectDir, 'node_modules/typescript/lib/tsserver.js');
  try {
    await readFile(tsserverPath);
  } catch {
    throw new Error(
      `${tsserverPath} does not exist — the installed typescript ships no tsserver (TypeScript 7 ` +
        "does not), so ts-lit-plugin has no host. Check the template's typescript pin."
    );
  }
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, [tsserverPath, '--disableAutomaticTypingAcquisition'], {
      cwd: projectDir,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    child.stdout.setEncoding('utf8');
    let buffered = '';
    let stderr = '';
    const pending = new Map();
    const findings = [];
    let seq = 0;
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`tsserver did not answer within 120s. stderr:\n${stderr}`));
    }, 120_000);
    const send = (command, args) => {
      seq += 1;
      child.stdin.write(`${JSON.stringify({ seq, type: 'request', command, arguments: args })}\n`);
      return seq;
    };
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.stdout.on('data', (chunk) => {
      const { messages, rest } = parseTsserverFrames(buffered + chunk);
      buffered = rest;
      for (const message of messages) {
        if (message.type !== 'response' || !pending.has(message.request_seq)) continue;
        const file = pending.get(message.request_seq);
        pending.delete(message.request_seq);
        if (!message.success) {
          clearTimeout(timer);
          child.kill();
          reject(
            new Error(`tsserver semanticDiagnosticsSync failed for ${file}: ${message.message}`)
          );
          return;
        }
        findings.push(...pluginFindingsFromDiagnostics(file, message.body));
        if (pending.size === 0) {
          clearTimeout(timer);
          child.stdin.end(
            `${JSON.stringify({ seq: seq + 1, type: 'request', command: 'exit' })}\n`
          );
          resolvePromise(findings);
        }
      }
    });
    for (const relativePath of relativePaths) {
      const file = join(projectDir, relativePath);
      send('open', { file, projectRootPath: projectDir });
      pending.set(send('semanticDiagnosticsSync', { file }), relativePath);
    }
  });
}

function assertExactFindings(surface, actual, expected) {
  const { missing, unexpected } = compareFindings(actual, expected);
  if (missing.length === 0 && unexpected.length === 0) {
    console.log(
      `[template-diagnostics] ${surface}: all ${expected.length} expected finding(s), nothing else`
    );
    return;
  }
  const describe = (findings) =>
    findings.map((f) => `  ${f.file}:${f.line} ${f.rule}`).join('\n') || '  (none)';
  throw new Error(
    `${surface} did not report exactly the planted findings.\n` +
      `missing (planted, not reported):\n${describe(missing)}\n` +
      `unexpected (reported, not planted):\n${describe(unexpected)}`
  );
}

/**
 * Prove the scaffold's template diagnostics work in a real install outside this workspace,
 * through both of its surfaces: the lit-analyzer CLI (`pnpm run lint`, CI) and ts-lit-plugin in
 * the project's TypeScript server (the editor). Fixtures and the reasoning behind their shape live
 * in scripts/lib/template-diagnostics.mjs. Every planted file is removed afterwards, pass or fail,
 * so the steps after this one see the scaffold exactly as shipped.
 *
 *   1. Clean phase: a custom element declared the way the scaffold README teaches, used from a
 *      template with a typed property binding and a declared event, alongside the scaffold's own
 *      <sb-hello-counter>: lit-analyzer must exit 0 with no findings. This covers "known custom
 *      elements produce no unknown-tag noise".
 *   2. Findings phase: one planted violation per line (unknown attribute, incompatible binding,
 *      unknown native and custom event, unregistered tag, missing import, unknown property):
 *      lit-analyzer must exit non-zero and report exactly those, and tsserver must report the same
 *      set through the plugin, with nothing from the clean template.
 */
async function templateDiagnosticsCheck(projectDir) {
  const planted = [];
  const plant = async (files) => {
    for (const [relativePath, source] of Object.entries(files)) {
      await writeFile(join(projectDir, relativePath), source, 'utf8');
      planted.push(relativePath);
    }
  };
  try {
    await plant(cleanPhaseFiles());
    console.log('\n[template-diagnostics] clean phase: lit-analyzer src');
    const clean = runLitAnalyzer(projectDir);
    if (clean.status !== 0 || clean.findings.length > 0) {
      throw new Error(
        `lit-analyzer reported ${clean.findings.length} finding(s) (exit ${clean.status}) on the ` +
          'clean fixture — declared custom elements must produce no findings'
      );
    }

    await plant(findingsPhaseFiles());
    const { expected } = buildFindingsFixture();
    console.log('\n[template-diagnostics] findings phase: lit-analyzer src');
    const cli = runLitAnalyzer(projectDir);
    if (cli.status === 0) {
      throw new Error('lit-analyzer exited 0 with planted template errors present');
    }
    assertExactFindings('lit-analyzer CLI', cli.findings, expected);

    console.log('\n[template-diagnostics] findings phase: ts-lit-plugin via the project tsserver');
    const editor = await collectEditorPluginFindings(projectDir, [
      FIXTURE_CLEAN_PATH,
      FIXTURE_FINDINGS_PATH,
    ]);
    assertExactFindings('ts-lit-plugin (tsserver)', editor, expected);
  } finally {
    for (const relativePath of planted) {
      await rm(join(projectDir, relativePath), { force: true });
    }
  }
}

const VERIFY_SEED_PATH = 'src/verify-seed.ts';
const withBeforeClose = (tag, markup) => (html) => html.replace(`</${tag}>`, `${markup}</${tag}>`);

// One planted mistake per statebloom-verify rung, each invisible to the rungs below it, and the
// text its report must contain: the finding and the fix. `index` rewrites index.html.
const VERIFY_SEEDS = [
  {
    rung: 'typecheck',
    seed: "export const count: number = 'one';\n",
    expect: ['TS2322', 'Fix: Make the value and the declared type agree.'],
  },
  {
    rung: 'template',
    seed: "import { html } from '@statebloom/view';\nexport const view = html`<sb-not-registered></sb-not-registered>`;\n",
    expect: ['no-unknown-tag-name', 'register the element with defineView({ tag })'],
  },
  {
    rung: 'lint',
    seed: "import { html, signal } from '@statebloom/view';\nconst count = signal(0);\nexport const view = html`<p>${count}</p>`;\n",
    expect: ['[SB201]', 'Fix: Write ${count()} instead of ${count}'],
  },
  {
    rung: 'boot',
    seed: [
      "import { defineView, html, signal } from '@statebloom/view';",
      'const source = signal(1);',
      'defineView({',
      "  tag: 'sb-verify-seed',",
      '  state: () => ({ snapshot: source() }),',
      '  template: ({ snapshot }) => html`<p>${snapshot}</p>`,',
      '});',
      "document.body.append(document.createElement('sb-verify-seed'));",
      '',
    ].join('\n'),
    index: withBeforeClose('body', `<script type="module" src="/${VERIFY_SEED_PATH}"></script>`),
    expect: ['[SB203] <sb-verify-seed>', 'Fix: Read the signal inside computed()'],
  },
  {
    rung: 'a11y',
    index: withBeforeClose('main', '<input type="text" />'),
    expect: ['axe label', 'Fix: Resolve any one of:'],
  },
  {
    rung: 'browser',
    browser: true,
    index: withBeforeClose('main', '<p style="color: #777; background: #888">low contrast</p>'),
    expect: ['axe color-contrast', 'Fix: Resolve any one of:'],
  },
];

/** Run the scaffold's installed statebloom-verify; never throws on its exit status. The tool gets
 *  no NODE_PATH from this script, nor the one a parent `pnpm run` set: only `extraEnv` adds one. */
function runVerify(projectDir, args, extraEnv = {}) {
  const env = { ...process.env };
  delete env.NODE_PATH;
  const result = spawnSync('pnpm', ['exec', 'statebloom-verify', ...args], {
    cwd: projectDir,
    encoding: 'utf8',
    env: { ...env, ...extraEnv },
  });
  if (result.error) throw result.error;
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  process.stdout.write(output);
  return { status: result.status, output };
}

/**
 * What a user does with `npm install -D @playwright/test`, minus the download: link this
 * repository's installed copy into the app's `node_modules`, where statebloom-verify looks.
 */
function installPlaywrightInApp(projectDir) {
  const source = realpathSync(join(repoRoot, 'node_modules/@playwright/test'));
  const scopeDir = join(projectDir, 'node_modules/@playwright');
  const link = join(scopeDir, 'test');
  mkdirSync(scopeDir, { recursive: true });
  symlinkSync(source, link, 'dir');
  console.log(`[verify] linked ${link} -> ${source}`);
}

/**
 * The scaffold passes `npm run verify` as shipped; `--browser` reports Playwright missing until the
 * app installs it, even with this repository's copy on NODE_PATH; then it passes with Playwright
 * installed, and each planted mistake stops the ladder at its own rung with its fix printed.
 * Planted files and index.html are restored after each seed, pass or fail.
 */
async function verifyCheck(projectDir) {
  console.log('\n[verify] pnpm run verify');
  runInherit('pnpm', ['run', 'verify'], projectDir);
  console.log('\n[verify] statebloom-verify --browser before Playwright is installed in the app');
  const missing = runVerify(projectDir, ['--browser'], {
    NODE_PATH: join(repoRoot, 'node_modules'),
  });
  if (
    missing.status !== 1 ||
    !missing.output.includes('--browser needs Playwright, and it is not installed.') ||
    !missing.output.includes('npm install -D @playwright/test vite')
  ) {
    throw new Error(
      `statebloom-verify --browser exited ${missing.status}; it must report that Playwright is ` +
        "not installed when only this repository's copy (on NODE_PATH) has it"
    );
  }
  installPlaywrightInApp(projectDir);
  console.log('\n[verify] statebloom-verify --browser');
  const browserRun = runVerify(projectDir, ['--browser']);
  if (browserRun.status !== 0 || !browserRun.output.includes('pass  browser')) {
    throw new Error('statebloom-verify --browser did not pass the scaffold as shipped');
  }
  const indexPath = join(projectDir, 'index.html');
  const index = await readFile(indexPath, 'utf8');
  for (const { rung, seed, index: editIndex, browser, expect } of VERIFY_SEEDS) {
    console.log(`\n[verify] planted mistake for the ${rung} rung`);
    try {
      if (seed !== undefined) await writeFile(join(projectDir, VERIFY_SEED_PATH), seed, 'utf8');
      if (editIndex !== undefined) await writeFile(indexPath, editIndex(index), 'utf8');
      const { status, output } = runVerify(projectDir, browser ? ['--browser'] : []);
      const missing = [`statebloom-verify: failed at ${rung}`, ...expect].filter(
        (text) => !output.includes(text)
      );
      if (status !== 1 || missing.length > 0) {
        throw new Error(
          `statebloom-verify on the ${rung} seed exited ${status}; missing from its report: ` +
            JSON.stringify(missing)
        );
      }
    } finally {
      await rm(join(projectDir, VERIFY_SEED_PATH), { force: true });
      await writeFile(indexPath, index, 'utf8');
    }
  }
}

const SCRATCH_PREFIX = 'create-statebloom-smoke-';

async function main() {
  // Reclaim old preserved scratch dirs from earlier failed runs before creating this run's
  // own. See scratch-dir-retention.mjs for why this is count-based and scoped to this exact prefix.
  await sweepPreservedScratchDirs({ prefix: SCRATCH_PREFIX, root: tmpdir() });
  const scratchRoot = await mkdtemp(join(tmpdir(), SCRATCH_PREFIX));
  // Printed unconditionally, before anything can fail, so a broken run still says where to look.
  console.log(`[create-statebloom-smoke] scratch root: ${scratchRoot}`);

  const tarballDir = join(scratchRoot, 'tarballs');
  const projectDir = join(scratchRoot, 'scaffold-project');
  await mkdir(tarballDir, { recursive: true });

  let failedStep = null;
  try {
    failedStep = 'build';
    await buildPackages();

    failedStep = 'pack';
    const tarballPaths = await packPackages(tarballDir);

    failedStep = 'scaffold';
    await scaffoldProject(projectDir);
    await scaffoldViaBinSymlink(scratchRoot);

    failedStep = 'pin-tarballs';
    await pinTarballsViaOverrides(projectDir, tarballPaths);

    failedStep = 'install';
    console.log(
      '\n[install] pnpm install --prefer-offline (release-age cooldown from pin-tarballs)'
    );
    runInherit('pnpm', ['--version'], projectDir);
    runInherit('pnpm', ['install', '--prefer-offline'], projectDir);

    failedStep = 'strict-layout';
    await assertStrictLayout(projectDir);

    failedStep = 'typecheck';
    console.log('\n[typecheck] pnpm run typecheck');
    runInherit('pnpm', ['run', 'typecheck'], projectDir);

    failedStep = 'lint';
    console.log('\n[lint] pnpm run lint');
    runInherit('pnpm', ['run', 'lint'], projectDir);

    // After `lint` (which runs lit-analyzer over the shipped templates and finds nothing) and
    // before `test`, which must see the scaffold without the planted fixtures;
    // templateDiagnosticsCheck removes them on the way out.
    failedStep = 'template-diagnostics';
    await templateDiagnosticsCheck(projectDir);

    // After lint and before build-template. The sequence runs static and cheap checks first, then
    // behaviour, then the production artifact: `test` runs vitest against the scaffold's source,
    // so it needs no `dist/`, and a broken behavioural contract is worth reporting before paying
    // for a production build. It also keeps the two steps that consume `dist/` (build-template,
    // verify-no-hmr) adjacent.
    //
    // This step is the only gate that runs the template's two suites (src/hello-counter.test.ts,
    // src/todo-store.test.ts). A devDependency that is installed but never run cannot be told
    // apart from one that does not work.
    failedStep = 'test';
    console.log('\n[test] pnpm run test');
    runInherit('pnpm', ['run', 'test'], projectDir);

    // After `test`, on the scaffold exactly as shipped: the one-command ladder adopters run.
    failedStep = 'verify';
    await verifyCheck(projectDir);

    failedStep = 'build-template';
    console.log('\n[build-template] pnpm run build');
    runInherit('pnpm', ['run', 'build'], projectDir);

    failedStep = 'verify-no-hmr';
    await verifyProductionBuildHasNoHmr(projectDir);

    failedStep = 'boot';
    console.log('\n[boot] pnpm run dev --host --port 0');
    await bootCheck(projectDir, async (url) => {
      failedStep = 'hmr-browser';
      console.log(`\n[hmr-browser] ${url}: edit src/hello-counter.ts in a headless browser`);
      await hmrBrowserCheck(projectDir, url);
    });

    failedStep = null;
    console.log(`\n[create-statebloom-smoke] all steps passed — cleaning up ${scratchRoot}`);
    await rm(scratchRoot, { recursive: true, force: true });

    console.log(
      JSON.stringify({
        verdict: 'ok',
        failedStep: null,
        scratchRoot: null,
        generatedAt: new Date().toISOString(),
      })
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`\n[create-statebloom-smoke] FAILED at step "${failedStep}": ${message}`);
    console.error(
      `[create-statebloom-smoke] scratch directory preserved for post-mortem: ${scratchRoot}`
    );
    console.log(
      JSON.stringify({
        verdict: 'failed',
        failedStep,
        scratchRoot,
        error: message,
        generatedAt: new Date().toISOString(),
      })
    );
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error('[create-statebloom-smoke] unhandled error:', error);
  process.exitCode = 1;
});
