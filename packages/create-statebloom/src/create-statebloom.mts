#!/usr/bin/env node
// create-statebloom CLI entry point. Compiled by `tsc` (see ../tsconfig.json, outDir "./bin")
// to bin/create-statebloom.mjs. `bin/` is build output and is gitignored (root .gitignore); the
// package's `prepack` script rebuilds it, so a pack or publish from a clean checkout ships the CLI.
//
// Zero new dependencies: pure node:fs, node:path, node:readline/promises.

import { realpathSync } from 'node:fs';
import { cp, readFile, rename, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isNonEmptyDirectory, rewritePackageJsonName, sanitizeProjectName } from './sanitize.js';

const DEFAULT_PROJECT_NAME = 'sb-app';

async function promptForTargetDir(): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await rl.question(`Project directory (${DEFAULT_PROJECT_NAME}): `);
    const trimmed = answer.trim();
    return trimmed.length > 0 ? trimmed : DEFAULT_PROJECT_NAME;
  } finally {
    rl.close();
  }
}

/** The package manager that launched the CLI, from the `npm_config_user_agent` every one of them
 *  sets (`pnpm/11.13.1 npm/? node/v24…`); npm when it is absent or unrecognised. */
export function detectPackageManager(
  userAgent: string | undefined
): 'bun' | 'npm' | 'pnpm' | 'yarn' {
  const name = userAgent?.split('/', 1)[0];
  return name === 'pnpm' || name === 'yarn' || name === 'bun' ? name : 'npm';
}

/** The lines printed after scaffolding, in the launching package manager's own commands. */
export function nextSteps(cdTarget: string, userAgent: string | undefined): string[] {
  const pm = detectPackageManager(userAgent);
  // `yarn dev` / `pnpm dev` / `bun run dev`: npm alone needs `run` for a custom script.
  const dev = pm === 'npm' || pm === 'bun' ? `${pm} run dev` : `${pm} dev`;
  return ['', 'Next steps:', `  cd ${cdTarget}`, `  ${pm} install`, `  ${dev}`, ''];
}

export async function run(argv: readonly string[]): Promise<number> {
  const positional = argv[0];
  const rawTargetDir =
    positional !== undefined && positional.trim().length > 0
      ? positional
      : await promptForTargetDir();

  const targetDir = resolve(process.cwd(), rawTargetDir);

  if (isNonEmptyDirectory(targetDir)) {
    console.error(
      `create-statebloom: refusing to scaffold into "${targetDir}" — it already exists and is not empty.`
    );
    return 1;
  }

  const templateDir = resolve(dirname(fileURLToPath(import.meta.url)), '../template');
  await cp(templateDir, targetDir, { recursive: true });
  // npm drops a file named `.gitignore` from a published package, so the template ships it as
  // `_gitignore` and the scaffold restores the name.
  await rename(join(targetDir, '_gitignore'), join(targetDir, '.gitignore'));

  const projectName = sanitizeProjectName(basename(targetDir));
  const packageJsonPath = join(targetDir, 'package.json');
  const packageJsonContents = await readFile(packageJsonPath, 'utf8');
  await writeFile(
    packageJsonPath,
    rewritePackageJsonName(packageJsonContents, projectName),
    'utf8'
  );

  console.log(`Scaffolded "${projectName}" in ${targetDir}`);
  const cdTarget = relative(process.cwd(), targetDir) || '.';
  for (const line of nextSteps(cdTarget, process.env.npm_config_user_agent)) console.log(line);
  return 0;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const exitCode = await run(argv);
  process.exitCode = exitCode;
}

/** True when this module is the process entry point, robust to symlinked launches and paths needing percent-encoding
 *  (spaces, #, non-ASCII) and Windows drive paths — `pathToFileURL` encodes exactly as
 *  `import.meta.url` does, unlike a hand-built `file://${argv1}`. */
export function isEntryPoint(metaUrl: string, argv1: string | undefined): boolean {
  if (argv1 === undefined) return false;
  try {
    // Package managers launch bins through a `node_modules/.bin` symlink; Node leaves argv[1]
    // as the link path while import.meta.url is the realpath.
    return metaUrl === pathToFileURL(realpathSync(argv1)).href;
  } catch {
    return false;
  }
}

// Only auto-run when executed directly (node bin/create-statebloom.mjs ...), not when
// imported by tests.
const isMain = isEntryPoint(import.meta.url, process.argv[1]);
if (isMain) {
  main().catch((error: unknown) => {
    console.error('create-statebloom failed:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
