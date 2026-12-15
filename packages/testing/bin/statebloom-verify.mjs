#!/usr/bin/env node
// `statebloom-verify [--browser] [--root <dir>]`: see src/verify/cli.ts. A thin shim over the
// compiled module.
import process from 'node:process';
import { runVerifyCli } from '../dist/verify/cli.js';

process.exitCode = await runVerifyCli(process.argv.slice(2));
