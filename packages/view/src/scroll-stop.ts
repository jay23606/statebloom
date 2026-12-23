// Keyboard access to a scroll container whose content may hold nothing focusable (WCAG 2.1.1): the
// popover's content and the resizable's panes. Internal: not re-exported from the package barrel.
import type { Dispose } from './signals.js';

const SCROLLS = /auto|scroll/;

/**
 * Makes `element` a Tab stop (`tabindex="0"`) while its content overflows it and it scrolls, on
 * either axis, so the arrow keys can scroll it. A stop needs a role to be announced, so an element
 * without one also becomes a `group`. An authored `tabindex` or `role` is left alone, and a focused
 * element keeps its stop. The returned function stops watching and removes what was written.
 *
 * It watches the size of `element` and of its child elements, and which children it has. Text changed
 * in place, directly inside `element`, is seen with the next of those changes.
 */
export function watchScrollStop(element: HTMLElement): Dispose {
  if (typeof ResizeObserver === 'undefined') return () => {};
  const written: string[] = [];
  const clear = (): void => {
    for (const name of written.splice(0)) element.removeAttribute(name);
  };

  const sizes = new ResizeObserver(() => {
    const { overflowX, overflowY } = getComputedStyle(element);
    const scrolls =
      (element.scrollHeight > element.clientHeight && SCROLLS.test(overflowY)) ||
      (element.scrollWidth > element.clientWidth && SCROLLS.test(overflowX));
    if (scrolls) {
      if (element.hasAttribute('tabindex')) return;
      element.tabIndex = 0;
      written.push('tabindex');
      if (element.hasAttribute('role')) return;
      element.setAttribute('role', 'group');
      written.push('role');
    } else if (!element.matches(':focus')) {
      clear();
    }
  });
  // Observing afresh reports once after the next layout, so an added text node counts too.
  const watch = (): void => {
    sizes.disconnect();
    for (const box of [element, ...element.children]) sizes.observe(box);
  };
  const children = new MutationObserver(watch);
  children.observe(element, { childList: true });
  watch();

  return () => {
    sizes.disconnect();
    children.disconnect();
    clear();
  };
}
