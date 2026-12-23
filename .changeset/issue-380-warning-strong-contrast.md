---
'@statebloom/ui': patch
---

`--warning-strong` and `--warning-strong-hover` are darker in the light and Catppuccin Latte themes,
so warning fills reach 3:1 against `--surface-muted`. Latte's `--warning-contrast` is now light
(base), as on its other tone fills. `progress({ tone: 'warning' })` paints with `--warning-strong`,
like the other tones (#380).
