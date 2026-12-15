import { defineConfig, mergeConfig } from 'vitest/config';
import rootConfig from '../../vitest.config.ts';

// Inherits the root config's `src/**/*.{test,spec}` include (resolved relative to this package) and
// resolve/extensionAlias settings, same shape as examples/generic-core-consumer. The DOM tests drive
// real custom-element DOM via happy-dom, opted in per-file (`// @vitest-environment happy-dom`)
// rather than globally, as @statebloom/view's own DOM tests (e.g. anchor-controller.test.ts) do.
export default mergeConfig(rootConfig, defineConfig({ test: {} }));
