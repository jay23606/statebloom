---
'@statebloom/ui': minor
'@statebloom/view': minor
---

**Breaking:** `@statebloom/ui/tokens.css` no longer declares `--radius-md` and `--radius-lg`, which
are Tailwind's own keys: loading it, or `styles.css`, used to resize every `rounded-md` and
`rounded-lg` in the host app to 10px and 16px. The radii are now `--sb-radius-sm` (6px),
`--sb-radius-md` (10px), `--sb-radius-lg` (16px) and `--sb-radius-xl` (24px), and the
`@theme inline` bridge adds two Tailwind radius keys, `--radius-control` (`rounded-control`, from
`--sb-radius-md`) and `--radius-surface` (`rounded-surface`, from `--sb-radius-lg`). Every
`@statebloom/ui` and `@statebloom/view` component uses those two utilities instead of
`rounded-[var(--radius-md)]` and `rounded-[var(--radius-lg)]`, and `item()`'s media box uses
`rounded-surface` instead of `rounded-lg`. A host that supplies its own theme instead of
`tokens.css` must define `--radius-control` and `--radius-surface` in its `@theme`.
`@statebloom/ui/merge` registers both, so a consumer `rounded-none` replaces them. Migration:
rename `--radius-md` to `--sb-radius-md` and `--radius-lg` to `--sb-radius-lg` in your overrides,
and replace `rounded-[var(--radius-md)]` with `rounded-control` and `rounded-[var(--radius-lg)]`
with `rounded-surface` in your markup (#83).
