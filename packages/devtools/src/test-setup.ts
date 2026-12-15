// Package-local vitest setup. The `@testing-library/jest-dom/vitest` entry auto-registers its
// matchers against vitest's `expect` (the a11y / render-HUD suites assert with `toHaveAttribute`)
// and ships the `declare module 'vitest'` augmentation that types those matchers. Being under
// `src/**`, this file is part of the package's `tsc` program, so the augmentation makes the
// matchers type-check when the package build compiles the test files.
import '@testing-library/jest-dom/vitest';
