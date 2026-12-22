// @vitest-environment happy-dom
// Node only: observes `process.on('unhandledRejection')`.
// Coverage for `createLazyComponent`, the runtime helper for lazily importing, registering,
// prefetching, and rendering a component. See packages/view/DESIGN.md, `lazy-component.ts`, for the design
// decision the AC1 tests cite, and the dedup-vs-cancel-and-restart reasoning behind the shape under
// test.
import { describe, expect, it, vi } from 'vitest';
import { createLazyComponent } from './lazy-component.js';
import { scaledTimeout } from './timeout-scale.test.support.js';

describe('createLazyComponent', () => {
  it('preload() never produces an unhandled promise rejection when the loader fails, but error/load() still observe it (AC4)', async () => {
    const rejections: unknown[] = [];
    const onUnhandled = (reason: unknown): void => {
      rejections.push(reason);
    };
    process.on('unhandledRejection', onUnhandled);
    try {
      const boom = new Error('prefetch failed');
      const lazy = createLazyComponent<string>(() => Promise.reject(boom));

      lazy.preload(); // fire-and-forget; caller never touches the returned promise at all

      await vi.waitFor(() => expect(lazy.error()).toBe(boom), { timeout: scaledTimeout(1000) });
      // Give a queued `unhandledRejection` event (if any) a turn to fire before asserting none did.
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(rejections).toEqual([]);

      // The shared error signal and a later real load() caller both still observe the failure and
      // can retry — preload() swallowing its own rejection does not hide it from anyone else.
      await expect(lazy.load()).rejects.toBe(boom);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });

  // --- Signals are read-only from the outside -------------------------------------------------------
});
