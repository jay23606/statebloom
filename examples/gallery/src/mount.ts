/**
 * A container for a widget that has to be created on an element already in the document (the virtual
 * list reads its viewport and hangs its live region next to the container). `render()` returns a
 * template that the shell commits after it returns, so `create` runs in a microtask, once the
 * container is attached.
 */
export function mountInto(
  className: string,
  create: (container: HTMLElement) => void
): HTMLElement {
  const container = document.createElement('div');
  container.className = className;
  queueMicrotask(() => create(container));
  return container;
}
