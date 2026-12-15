# StateBloom: notes for coding agents

- Writing an application with StateBloom: read the skill at `packages/view/skills/statebloom/SKILL.md` first. A project made by `create-statebloom` has the same skill at `.agents/skills/statebloom/SKILL.md`.
- Before guessing an export or a diagnostic, ask `statebloom-help`, the `bin` of `@statebloom/view`. It prints an export's signature and import path, or a diagnostic code's rewrite, offline. Here, run `node packages/view/bin/statebloom-help.mjs <export|code>` after `pnpm build`; export lookups also need its index, written by `cd site && npm install && npm run gen:api`.
- Changing StateBloom itself: follow `CONTRIBUTING.md`.
- Documentation: https://statebloom-docs.pages.dev/
