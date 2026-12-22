/**
 * True when Alt, Ctrl or Meta is held. Such a chord on a navigation key belongs to the browser or
 * the system (Alt+Left and Cmd+Left are history back), so a widget returns early and leaves the
 * event alone unless it documents the chord. Shift is not one of them.
 */
export function hasCommandModifier(event: KeyboardEvent): boolean {
  return event.altKey || event.ctrlKey || event.metaKey;
}

/**
 * True for the Alt+Arrow chords a list popup handles (APG combobox): Alt+ArrowDown and Alt+ArrowUp
 * open a closed list, and Alt+ArrowUp commits and closes an open one.
 */
export function isListAltArrow(event: KeyboardEvent, open: boolean): boolean {
  if (!event.altKey || event.ctrlKey || event.metaKey) return false;
  return event.key === 'ArrowUp' || (event.key === 'ArrowDown' && !open);
}
