import { describe, expect, it } from 'vitest';
import { confirm, reject } from './fake-server.js';
import { createKernelTodoStore } from './kernel-store.js';

describe('createKernelTodoStore', () => {
  it('optimistic edit overlays the projection immediately (before any server verdict)', () => {
    const kt = createKernelTodoStore();
    expect(kt.done()).toBe(false);
    kt.edit({ done: true });
    expect(kt.done()).toBe(true); // optimistic overlay, no confirm needed
  });

  it('confirmed edit stays applied', () => {
    const kt = createKernelTodoStore();
    const id = kt.edit({ title: 'Ship the demo' });
    confirm(kt.store, id);
    expect(kt.title()).toBe('Ship the demo');
  });

  it('forced reject drops the overlay AND surfaces a reject label (no silent revert)', () => {
    const kt = createKernelTodoStore();
    const baseTitle = kt.title();
    const id = kt.edit({ title: 'Optimistic title' });
    expect(kt.title()).toBe('Optimistic title');
    reject(kt.store, id);
    expect(kt.title()).toBe(baseTitle); // reverted...
    expect(kt.rejectedLabel()).toBeDefined(); // ...and surfaced, not silent
  });

  it('projectionAt reconstructs prior states (time-travel)', () => {
    const kt = createKernelTodoStore();
    kt.edit({ title: 'Second' });
    const steps = kt.store.stepCount();
    // Step 0 is the authoritative base ("Write the docs"); the latest step is the "Second" edit.
    expect(kt.store.projectionAt(kt.todo, 0)?.value.title).toBe('Write the docs');
    expect(kt.store.projectionAt(kt.todo, steps)?.value.title).toBe('Second');
  });
});
