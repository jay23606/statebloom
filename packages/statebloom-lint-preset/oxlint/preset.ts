// Generic rule (the "as any" half of `pnpm run check:parse-once`; the raw-string-ID
// branded-types half is the host app's own domain convention and is not part of this preset):
//
// `as any` bypasses the type system entirely — it is the sharpest possible escape hatch from
// "parse, don't validate" and defeats every downstream type check. oxlint already ships a built-in
// rule for this (`typescript/no-explicit-any`, ESLint-compatible alias
// `@typescript-eslint/no-explicit-any`), so there is no custom ast-grep rule here: this file is
// purely an oxlint config entry enabling that built-in rule, not a reimplementation of it.
//
// Severity is `warn`, not `error`: the check is advisory (the host app's bash check prints a warning
// above a threshold count and never fails the build), and a hard `error` would flag the existing
// `any`/`as any` usage in this repo (mostly in test files). Consumers that want a blocking gate can
// override the severity via their own `extends` chain (see this package's README).
import { defineConfig } from 'oxlint';

export default defineConfig({
  rules: {
    'typescript/no-explicit-any': 'warn',
  },
});
