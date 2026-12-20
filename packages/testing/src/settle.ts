/**
 * Resolve after pending scheduled renders commit. A no-op micro-await for the default synchronous
 * schedule (a signal write re-renders inline under `defineView`'s default scheduler);
 * drains the microtask queue for an injected microtask-coalescing scheduler. rAF-based schedulers
 * need the adopter's own fake timers (`vi.useFakeTimers()` + `advanceTimersToNextFrame`).
 * A dependency-free helper cannot advance those timers generically.
 */
export async function settle(): Promise<void> {
  await Promise.resolve();
}
