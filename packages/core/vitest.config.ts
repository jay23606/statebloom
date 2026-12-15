import { defineConfig, mergeConfig } from 'vitest/config';
import rootConfig from '../../vitest.config.ts';

// Vitest 5 does not search ancestor directories for a config, so the package's bare `vitest run`
// imports the root config explicitly. It supplies the include/exclude, `globals`, setup file,
// timeouts and `provide`d timeout scale.
//: `isolate: false` reuses one worker across test files (no per-file worker spawn). Trialled
// in a Docker container (2 CPUs): passed fixed order and 3 shuffled seeds.
export default mergeConfig(rootConfig, defineConfig({ test: { isolate: false } }));
