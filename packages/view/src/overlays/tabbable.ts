// Which elements Tab reaches, for the overlays that place or wrap focus themselves: the modal
// overlay's initial focus and Tab-wrap ends, and the popover's initial focus. Internal: not
// re-exported from `overlays/index.ts` or the package barrel.
//
// A selector alone cannot answer it. `input:not([disabled])` matches `<input type="hidden">`, and no
// selector sees `tabindex="-1"` on a native control, a `hidden`, `display: none` or closed
// `<details>` subtree, or an `inert` ancestor. So a broad selector finds the candidates and
// {@link isTabbable} tests each one.

// Elements that can be Tab stops without a `tabindex`, plus any element with one.
const CANDIDATES =
  'a[href], area[href], audio[controls], button, iframe, input, select, summary, textarea, video[controls], [contenteditable], [tabindex]';

/**
 * Whether `element` is a Tab stop: its `tabIndex` is 0 or more (an editing host counts as 0), it is
 * not disabled, not `<input type="hidden">`, not inside an `inert` subtree, and it is rendered and
 * visible (`checkVisibility()`, which is false inside `hidden`, `display: none`, a closed
 * `<details>` and `visibility: hidden`).
 *
 * `checkVisibility()` is Baseline widely available; the check only skips it in the DOM test
 * environments (jsdom), which do not implement it.
 */
export function isTabbable(element: HTMLElement): boolean {
  // An editing host (`contenteditable` on an element whose parent is not editable) is a Tab stop
  // without a `tabindex`; engines disagree on the `tabIndex` they report for it.
  const editingHost =
    element.isContentEditable && element.parentElement?.isContentEditable !== true;
  const tabIndex = editingHost && !element.hasAttribute('tabindex') ? 0 : element.tabIndex;
  if (tabIndex < 0 || element.matches(':disabled') || element.closest('[inert]') !== null) {
    return false;
  }
  if (element.localName === 'input' && (element as HTMLInputElement).type === 'hidden') {
    return false;
  }
  return (
    typeof element.checkVisibility !== 'function' ||
    element.checkVisibility({ visibilityProperty: true })
  );
}

/** The Tab stops inside `root`, in document order. Positive `tabindex` values are not reordered. */
export function tabbableElements(root: ParentNode): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(CANDIDATES)).filter(isTabbable);
}

/** The first Tab stop inside `root`, in document order, or `null`. */
export function firstTabbable(root: ParentNode): HTMLElement | null {
  for (const element of root.querySelectorAll<HTMLElement>(CANDIDATES)) {
    if (isTabbable(element)) return element;
  }
  return null;
}
