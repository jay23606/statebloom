// Intent-revealing DOM lifecycle operations. Thin wrappers over plain DOM mutation —
// their value is naming (a reviewer reads `reconnect(el)` and immediately understands "this is
// exercising a controller re-attach", not "some element got removed and re-appended") plus a single
// place to assert connectedCallback/disconnectedCallback firing.

/** Append `el` to `parent` (default document.body), firing connectedCallback. */
export function connect(el: HTMLElement, parent: ParentNode = document.body): void {
  parent.append(el);
}

/** Remove `el` from the DOM, firing disconnectedCallback. */
export function disconnect(el: HTMLElement): void {
  el.remove();
}

/** disconnect then connect — exercises reconnect paths (controllers re-attaching). */
export function reconnect(el: HTMLElement, parent: ParentNode = document.body): void {
  disconnect(el);
  connect(el, parent);
}
