/** @vitest-environment node */
import { describe, expect, it } from 'vitest';

describe('importing @statebloom/devtools without a DOM', () => {
  it('does not throw at import time', async () => {
    expect(typeof HTMLElement).toBe('undefined');
    const mod = await import('./index.js');
    expect(typeof mod.installStatebloomDevtools).toBe('function');
  });
});
