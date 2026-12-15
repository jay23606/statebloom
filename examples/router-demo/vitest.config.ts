import { defineConfig, mergeConfig } from 'vitest/config';
import rootConfig from '../../vitest.config.ts';

// Inherit the repo-wide vitest config; scoped to this example's own `src/` when run from here.
export default mergeConfig(rootConfig, defineConfig({}));
