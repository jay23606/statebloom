// `@statebloom/view` keeps its copy internal; this one is a copy so neither package exports it.

/**
 * True when Alt, Ctrl or Meta is held. Such a chord on a navigation key belongs to the browser or
 * the system (Alt+Left and Cmd+Left are history back), so a widget returns early and leaves the
 * event alone unless it documents the chord. Shift is not one of them.
 */
export function hasCommandModifier(event: KeyboardEvent): boolean {
  return event.altKey || event.ctrlKey || event.metaKey;
}
