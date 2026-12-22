/**
 * Focus `el` without scrolling. An element without a `tabindex` gets `tabindex="-1"` for as long as
 * it holds focus; removing the attribute while it is focused would drop focus again.
 */
export function focusTransiently(el: HTMLElement): void {
  if (el.hasAttribute('tabindex')) {
    el.focus({ preventScroll: true });
    return;
  }
  el.setAttribute('tabindex', '-1');
  el.focus({ preventScroll: true });
  if (document.activeElement === el) {
    el.addEventListener('blur', () => el.removeAttribute('tabindex'), { once: true });
  } else {
    el.removeAttribute('tabindex');
  }
}
