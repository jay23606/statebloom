---
'@statebloom/view': minor
---

`createVirtualList` and `createTable` take an opt-in `keymap` option (type `VirtualListKeymap`):

- `preview: { key, onPreview }` previews the cursor row. A tap of `key` opens the preview and the
  next tap closes it; holding the key shows it until release or until the grid loses focus.
  `onPreview(rank, row, open)` is also called when the cursor moves while the preview is open.
  `VirtualList.closePreview()` closes it from code.
- `toggleSelection` names the keys that toggle the cursor row's selection in place of Space, for
  example `['x', 'Shift+Space']`.
- `keepSelection: true` keeps the selection when the cursor moves.

With a `keymap` and no `onSelectionChange`, the grid sets no `aria-multiselectable` and takes no
selection key or modifier click. Without `keymap` nothing changes. The `/virtual-list` and `/table`
entries no longer bundle lit-html's `repeat` and `ref` directives. (#350)
