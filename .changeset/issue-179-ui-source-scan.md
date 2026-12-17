---
'@statebloom/ui': patch
---

`styles.css` is now built only from the component sources (`packages/ui/src` and the styled form
primitives in `packages/view/src`). Tailwind's automatic source detection is off, so class names
that appear in `README.md`, `DESIGN.md` or test files no longer become rules (#179). These rules
left the stylesheet; no component emits them: `z-base`, `z-sticky`, `z-dev`, `col-start-1`,
`col-start-2`, `grid-cols-[max-content_1fr]`, `bg-accent-soft`, `bg-accent-strong`, `px-10`,
`duration-base`, `duration-slow` and `data-[state=checked]:bg-success-soft`. The theme custom
properties only those rules or prose referenced (`--radius-md`, `--radius-lg`, `--color-surface`,
`--color-accent-soft`, `--color-info-soft`, `--ring-width-focus`, `--outline-width-focus`,
`--stroke-width-icon`, `--radius-control`, `--container-sb-*`, `--shadow-*`, `--z-index-base`,
`--z-index-sticky`, `--z-index-dev`) are no longer declared in the stylesheet's `@layer theme`
block; `tokens.css` still defines them. A page that used one of the removed classes through
`styles.css` alone must add its own rule.
