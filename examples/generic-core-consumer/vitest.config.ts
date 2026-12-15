import { defineConfig, mergeConfig } from 'vitest/config';
import rootConfig from '../../vitest.config.ts';

// Inherits the root config's `src/**/*.{test,spec}` include (resolved relative to this package) and
// resolve/extensionAlias settings. The smoke suite is pure in-memory (no PGlite engine), so the
// default 5s timeout is ample — no override needed, unlike reference-consumer.
export default mergeConfig(rootConfig, defineConfig({ test: {} }));
