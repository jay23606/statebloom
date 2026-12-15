import { describe, expect, it } from 'vitest';
import { createAbortHandle } from './abort-handle.js';

describe('createAbortHandle', () => {
  it('renew() returns a fresh, non-aborted signal', () => {
    const handle = createAbortHandle();
    const signal = handle.renew();
    expect(signal.aborted).toBe(false);
  });

  it('renew() aborts the previously issued signal (abort-on-rebuild)', () => {
    const handle = createAbortHandle();
    const first = handle.renew();
    expect(first.aborted).toBe(false);
    const second = handle.renew();
    expect(first.aborted).toBe(true);
    expect(second.aborted).toBe(false);
    expect(second).not.toBe(first);
  });

  it('renew() is safe to call repeatedly, each call cancelling only the immediately preceding signal', () => {
    const handle = createAbortHandle();
    const one = handle.renew();
    const two = handle.renew();
    const three = handle.renew();
    expect(one.aborted).toBe(true);
    expect(two.aborted).toBe(true);
    expect(three.aborted).toBe(false);
  });

  it('dispose() aborts the currently tracked in-flight signal (abort-on-dispose)', () => {
    const handle = createAbortHandle();
    const signal = handle.renew();
    expect(signal.aborted).toBe(false);
    handle.dispose();
    expect(signal.aborted).toBe(true);
  });

  it('dispose() is a no-op when nothing has ever been renewed', () => {
    const handle = createAbortHandle();
    expect(() => handle.dispose()).not.toThrow();
  });

  it('dispose() does not throw when called more than once', () => {
    const handle = createAbortHandle();
    handle.renew();
    handle.dispose();
    expect(() => handle.dispose()).not.toThrow();
  });

  it('renew() after dispose() hands out a fresh, non-aborted signal', () => {
    const handle = createAbortHandle();
    const signal = handle.renew();
    handle.dispose();
    expect(signal.aborted).toBe(true);
    const next = handle.renew();
    expect(next.aborted).toBe(false);
  });

  it('independent handles track independent in-flight requests', () => {
    const a = createAbortHandle();
    const b = createAbortHandle();
    const signalA = a.renew();
    const signalB = b.renew();
    a.dispose();
    expect(signalA.aborted).toBe(true);
    expect(signalB.aborted).toBe(false);
  });
});
