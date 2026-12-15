import { describe, expect, it } from 'vitest';
import { settle } from './settle.js';

describe('settle', () => {
  it('resolves (a bare microtask drain — no-op for the default synchronous schedule)', async () => {
    await expect(settle()).resolves.toBeUndefined();
  });

  it('drains a pending microtask-coalesced write scheduled before it is called', async () => {
    let flushed = false;
    Promise.resolve().then(() => {
      flushed = true;
    });
    expect(flushed).toBe(false);
    await settle();
    expect(flushed).toBe(true);
  });
});
