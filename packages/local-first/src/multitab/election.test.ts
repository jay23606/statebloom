import { describe, expect, it } from 'vitest';
import { electLeader } from './election.js';
import { flushAsync, makeFakeLockManager } from './testing.js';

describe('electLeader', () => {
  it('elects exactly one leader; the second waits until the first releases', async () => {
    const locks = makeFakeLockManager();
    const order: string[] = [];
    const a = electLeader('opfs-ahp://ws', locks, () => order.push('A'));
    electLeader('opfs-ahp://ws', locks, () => order.push('B'));
    await flushAsync();
    expect(order).toEqual(['A']); // only A leads while it holds the lock
    a.release();
    await flushAsync();
    expect(order).toEqual(['A', 'B']); // B promotes once A releases
  });

  it('becomes sole leader immediately without a LockManager', () => {
    let led = false;
    const e = electLeader('opfs-ahp://ws', undefined, () => {
      led = true;
    });
    expect(led).toBe(true);
    expect(() => e.release()).not.toThrow();
  });

  it('a released waiter never leads and hands the lock to the next waiter', async () => {
    const locks = makeFakeLockManager();
    const order: string[] = [];
    const a = electLeader('opfs-ahp://ws', locks, () => order.push('A'));
    const b = electLeader('opfs-ahp://ws', locks, () => order.push('B'));
    electLeader('opfs-ahp://ws', locks, () => order.push('C'));
    await flushAsync();
    expect(order).toEqual(['A']); // B and C are queued behind A

    b.release(); // B's runtime is disposed while still waiting for the lock
    a.release();
    await flushAsync();

    // B's callback must not run onLeader() and hold the lock, or C would never lead.
    expect(order).toEqual(['A', 'C']);
  });

  it('a released waiter does not hold the lock after being granted it', async () => {
    const locks = makeFakeLockManager();
    const order: string[] = [];
    const a = electLeader('opfs-ahp://ws', locks, () => order.push('A'));
    const b = electLeader('opfs-ahp://ws', locks, () => order.push('B'));
    await flushAsync();

    b.release();
    a.release();
    await flushAsync();
    expect(order).toEqual(['A']); // B was released before acquisition: onLeader never fires

    // The lock is free again: a later runtime is elected immediately.
    electLeader('opfs-ahp://ws', locks, () => order.push('D'));
    await flushAsync();
    expect(order).toEqual(['A', 'D']);
  });
});
