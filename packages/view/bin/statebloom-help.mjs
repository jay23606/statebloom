#!/usr/bin/env node
// `statebloom-help <code|export>`: see src/help-cli.ts. A thin shim over the compiled module.
import process from 'node:process';
import { runHelpCli } from '../dist/help-cli.js';

process.exitCode = runHelpCli(process.argv.slice(2));
