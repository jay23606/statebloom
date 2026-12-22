// Test-only helper. The `.test.` in the name keeps the compiled file out of the published package
// (`files`: `!dist/**/*.test.*`), and the name does not match Vitest's `*.test.ts` include.

/**
 * Run `act` and throw what a custom-element reaction threw during it (an `AggregateError` when
 * more than one did). A browser does not let an
 * exception from `connectedCallback` or `attributeChangedCallback` reach the `append()` or
 * `setAttribute()` caller; it reports it to `window` while that call is still running.
 */
export function surfaceReactionErrors(act: () => void): void {
  const reported: unknown[] = [];
  const onError = (event: ErrorEvent): void => {
    // Claimed here, so Vitest does not also count it as an unhandled error.
    event.preventDefault();
    event.stopImmediatePropagation();
    reported.push(event.error);
  };
  window.addEventListener('error', onError, true);
  try {
    act();
  } finally {
    window.removeEventListener('error', onError, true);
  }
  if (reported.length > 1) throw new AggregateError(reported, 'several reactions threw');
  if (reported.length === 1) throw reported[0];
}
