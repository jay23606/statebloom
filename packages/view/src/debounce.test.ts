import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDebouncedCallback, DEFAULT_DEBOUNCE_MS } from './debounce.js';

describe('createDebouncedCallback', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('collapses a rapid burst of calls into one delayed invocation with the LATEST argument', () => {
    const fn = vi.fn();
    const debounced = createDebouncedCallback(fn, 200);

    debounced.call('a');
    vi.advanceTimersByTime(50);
    debounced.call('b');
    vi.advanceTimersByTime(50);
    debounced.call('c');
    vi.advanceTimersByTime(200);

    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('c');
  });

  it('honors the delay — does not invoke before it elapses, invokes right after', () => {
    const fn = vi.fn();
    const debounced = createDebouncedCallback(fn, 200);

    debounced.call('x');
    vi.advanceTimersByTime(199);
    expect(fn).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('x');
  });

  it('cancel() cancels a pending invocation — no stray call after the original delay elapses', () => {
    const fn = vi.fn();
    const debounced = createDebouncedCallback(fn, 200);

    debounced.call('x');
    debounced.cancel();
    vi.advanceTimersByTime(200);

    expect(fn).not.toHaveBeenCalled();
  });

  it('cancel() is a no-op when nothing is pending', () => {
    const fn = vi.fn();
    const debounced = createDebouncedCallback(fn, 200);
    expect(() => debounced.cancel()).not.toThrow();
    vi.advanceTimersByTime(200);
    expect(fn).not.toHaveBeenCalled();
  });

  it('a call after cancel() schedules a fresh invocation', () => {
    const fn = vi.fn();
    const debounced = createDebouncedCallback(fn, 200);

    debounced.call('x');
    debounced.cancel();
    debounced.call('y');
    vi.advanceTimersByTime(200);

    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('y');
  });

  it('a settled invocation does not leave a stray pending timer (independent calls each get their own delay)', () => {
    const fn = vi.fn();
    const debounced = createDebouncedCallback(fn, 200);

    debounced.call('first');
    vi.advanceTimersByTime(200);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenLastCalledWith('first');

    debounced.call('second');
    vi.advanceTimersByTime(200);
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn).toHaveBeenLastCalledWith('second');
  });

  it('falls back to DEFAULT_DEBOUNCE_MS when no delay is given', () => {
    const fn = vi.fn();
    const debounced = createDebouncedCallback(fn);

    debounced.call('x');
    vi.advanceTimersByTime(DEFAULT_DEBOUNCE_MS - 1);
    expect(fn).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
