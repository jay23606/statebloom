#!/usr/bin/env node
// StateBloom release: the one command that publishes. In order, stopping at the first failure:
//   0. inside GitHub Actions, the repository gate (`publishRepositoryFinding` in
//      scripts/lib/statebloom-publish.mjs): a real publish runs only in the repository
//      `PUBLIC_REPO` names, the one npm checks each provenance attestation against. Checked before
//      anything is built; outside GitHub Actions there is nothing to check;
//   1. `pnpm run pack:check` packs every package in `PUBLIC_PACKAGES` (each `prepack` builds it),
//      checks the tarballs and installs them into a clean project;
//   2. `releaseCheck` over the workspace manifests: no package in `PUBLIC_PACKAGES` is still
//      `"private": true`, every workspace package a public package needs at run time is public
//      too, and no unlisted package would publish;
//   3. `pnpm changeset publish`, with any arguments given to this script (for example `--otp`),
//      and with lifecycle scripts off (`pnpm_config_ignore_scripts`), so it publishes the output
//      step 1 built and checked. `changeset publish` publishes the packages of one dependency
//      level in parallel, and it orders levels by run-time dependencies only: `@statebloom/view`
//      and `@statebloom/local-first` share a level although local-first's build type-checks
//      against view's `dist/`, so running each `prepack` there would race view's `clean-dist`
//      against local-first's build. Step 1 builds in `PUBLIC_PACKAGES` order, one at a time.
//
// Under pnpm, `changeset publish` publishes each package with `pnpm publish`. Inside GitHub Actions
// with `id-token: write`, `pnpm publish` exchanges the job's OIDC token for a short-lived npm token
// (trusted publishing), and with `PNPM_CONFIG_PROVENANCE=true` it attaches a provenance
// attestation or fails; the `publish` job of .github/workflows/publish.yml, which runs in the
// `npm-publish` environment the trusted publishers name, sets both up.
//
// `pnpm release --dry-run` publishes nothing. Step 0 does not stop it. Step 2 fails on closure and
// unlisted-package findings and lists, without failing, what blocks a real publish: each package
// still `"private": true` and a repository step 0 would refuse. Step 3 becomes
// `pnpm publish --dry-run` for each package in `PUBLIC_PACKAGES`, in that order, from its
// directory, with lifecycle scripts off: it packs the output step 1 built exactly as the publish
// would (`workspace:` specifiers rewritten, which `npm publish` would not do) and prints each
// `<name>@<version>` and the registry it would go to. `changeset publish` has no dry run.
//
// Usage: `pnpm release [--dry-run | <changeset publish arguments>]`, from the repository root,
// after `pnpm changeset version` has been committed. Exit: 0 when the publish or dry run
// succeeded; 1 when a step failed, with the step named and nothing published.
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PUBLIC_PACKAGES,
  publishRepositoryFinding,
  readWorkspaceManifests,
  releaseArguments,
  releaseCheck,
} from './lib/statebloom-publish.mjs';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Step 3 of a dry run, per package. Lifecycle scripts are off through the environment. */
const PUBLISH_DRY_RUN_ARGS = ['publish', '--dry-run', '--no-git-checks'];

/** Run a command in `dir` (repository-relative) with inherited stdio; true when it exited 0. */
function run(cmd, args, env = process.env, dir = '.') {
  console.log(`\n[release] ${cmd} ${args.join(' ')}${dir === '.' ? '' : `  (in ${dir})`}`);
  const result = spawnSync(cmd, args, { cwd: join(repoRoot, dir), env, stdio: 'inherit' });
  if (result.error) throw result.error;
  return result.status === 0;
}

function main() {
  let mode;
  try {
    mode = releaseArguments(process.argv.slice(2));
  } catch (error) {
    console.error(`[release] ${/** @type {Error} */ (error).message}`);
    return 1;
  }
  const { dryRun, publishArgs } = mode;

  const repositoryFinding = publishRepositoryFinding(process.env);
  if (repositoryFinding !== null && !dryRun) {
    console.error('\n[release] FAILED at step "repository"; nothing was built or published:');
    console.error(`  - ${repositoryFinding}`);
    return 1;
  }

  if (!run('pnpm', ['run', 'pack:check'])) {
    console.error('\n[release] FAILED at step "pack-check"; nothing was published.');
    return 1;
  }

  console.log('\n[release] checking the publish closure');
  const workspace = readWorkspaceManifests(repoRoot);
  const { failures, blocksPublish } = releaseCheck(workspace, { dryRun });
  if (failures.length > 0) {
    console.error('\n[release] FAILED at step "publish-closure"; nothing was published:');
    for (const finding of failures) console.error(`  - ${finding}`);
    return 1;
  }

  const publishEnv = { ...process.env, pnpm_config_ignore_scripts: 'true' };
  if (!dryRun) {
    if (!run('pnpm', ['changeset', 'publish', ...publishArgs], publishEnv)) {
      console.error('\n[release] FAILED at step "publish".');
      return 1;
    }
    return 0;
  }

  // Step 2 passed, so every name in PUBLIC_PACKAGES has a workspace package.
  const failed = [];
  for (const name of PUBLIC_PACKAGES) {
    const dir = workspace.get(name).dir;
    if (!run('pnpm', PUBLISH_DRY_RUN_ARGS, publishEnv, dir)) failed.push(name);
  }
  if (failed.length > 0) {
    console.error(`\n[release] FAILED at step "publish-dry-run" for ${failed.join(', ')}.`);
    return 1;
  }
  const count = PUBLIC_PACKAGES.length;
  console.log(`\n[release] dry run passed for ${count} packages; nothing was published.`);
  const blockers = [...blocksPublish, ...(repositoryFinding === null ? [] : [repositoryFinding])];
  if (blockers.length > 0) {
    console.log('[release] each of these blocks a real publish:');
    for (const blocker of blockers) console.log(`  - ${blocker}`);
  }
  return 0;
}

process.exitCode = main();
