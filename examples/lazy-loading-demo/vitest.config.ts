import { defineConfig, mergeConfig } from 'vitest/config';
import rootConfig from '../../vitest.config.ts';

// Inherits the root config's `src/**/*.{test,spec}` include (resolved relative to this package) and
// resolve/extensionAlias settings, same shape as examples/devtools-demo. The demo's DOM tests drive
// real custom-element behavior via happy-dom, opted in per-file (`// @vitest-environment happy-dom`).
export default mergeConfig(rootConfig, defineConfig({ test: {} }));
