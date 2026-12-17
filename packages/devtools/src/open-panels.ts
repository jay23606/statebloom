// The Escape key for the dev panels that take focus (inspector, signal graph, time-travel).
//
// The panels are not modal: focus can leave one while it stays open, so an Escape handler bound on
// the panel's own element stops working the moment the user tabs out of it. While any panel is open,
// one `keydown` listener on `document` closes the panel that was opened last (the topmost one when
// two are open), once per Escape, and does nothing for an Escape another handler already used
// (`defaultPrevented`: a select popup, an app dialog).
//
// The stack is module-level because "topmost" is a page-wide question across installations. It holds
// an element only while that element is open and connected, and the listener exists only while the
// stack is not empty, so a page with every panel closed carries nothing.
interface ClosablePanel {
  close(): void;
}

const openPanels: ClosablePanel[] = [];

function onDocumentKeyDown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || event.defaultPrevented) return;
  openPanels.at(-1)?.close();
}

/** Marks `panel` as the topmost open panel and starts listening for Escape on `document`. */
export function pushOpenPanel(panel: ClosablePanel): void {
  removeOpenPanel(panel);
  if (openPanels.length === 0) document.addEventListener('keydown', onDocumentKeyDown);
  openPanels.push(panel);
}

/** Drops `panel` from the stack (it closed or left the document); stops listening once none is open. */
export function removeOpenPanel(panel: ClosablePanel): void {
  const index = openPanels.indexOf(panel);
  if (index === -1) return;
  openPanels.splice(index, 1);
  if (openPanels.length === 0) document.removeEventListener('keydown', onDocumentKeyDown);
}
