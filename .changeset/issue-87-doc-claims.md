---
'@statebloom/ui': patch
---

The `@statebloom/ui` README and DESIGN notes no longer show classes that compile to nothing: `bg-success` is `bg-success-strong`, and the README says that `tabs` renders no classes of its own, so `tabClass` is where it is styled. A new check, `pnpm run check:doc-examples`, compiles the utility classes the docs show against `tokens.css` and fails on one that produces no rule.
