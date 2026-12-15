// The rule `radio-group.ts` and `toggle-group.ts` share for an editable control nested inside one of
// their items. An item handles keys and clicks on itself and on its decorative content (an icon, a
// label span). An editable control inside the item owns its own keys and clicks, exactly as a control
// placed in the group outside any item does: typing a space, moving the caret, opening a select or
// clicking into a field must neither select or toggle the item nor take focus from the control.
//
// Imports nothing; ships no human text.

const EDITABLE_TAGS: ReadonlySet<string> = new Set(['input', 'select', 'textarea']);

/** An `input`, `select` or `textarea`, a `contenteditable` region (any value but `"false"`), or a
 * form-associated custom element (its class declares `static formAssociated = true`). */
function isEditableControl(element: Element): boolean {
  if (EDITABLE_TAGS.has(element.localName)) return true;
  const editable = element.getAttribute('contenteditable');
  if (editable !== null && editable !== 'false') return true;
  const type = element.constructor;
  return 'formAssociated' in type && type.formAssociated === true;
}

/** Whether `target` (an event target that is `item` or inside it) is, or sits inside, an editable
 * control strictly below `item`. `false` for a target that is not a node. */
export function isInsideEditableControl(target: EventTarget | null, item: Node): boolean {
  let current = target as Node | null;
  if (current === null || typeof current.nodeType !== 'number') return false;
  while (current !== null && current !== item) {
    if (current.nodeType === Node.ELEMENT_NODE && isEditableControl(current as Element)) {
      return true;
    }
    current = current.parentNode;
  }
  return false;
}
