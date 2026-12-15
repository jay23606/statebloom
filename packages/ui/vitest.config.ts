import { defineConfig, mergeConfig } from 'vitest/config';
import rootConfig from '../../vitest.config.ts';

// Vitest does not pick up the root config from an ancestor directory, so the package's bare
// `vitest run` imports it explicitly. It supplies the include/exclude, `globals`, setup file,
// timeouts and `provide`d timeout scale.
export default mergeConfig(rootConfig, defineConfig({ test: {} }));
