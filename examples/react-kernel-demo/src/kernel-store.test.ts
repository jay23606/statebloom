import { describe, expect, it } from 'vitest';
import { confirm, reject } from './fake-server.js';
import { createKernelTodoStore, describeRejectedChange } from './kernel-store.js';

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

  it('forced reject drops the overlay AND keeps the refused change (no silent revert)', () => {
    const kt = createKernelTodoStore();
    const baseTitle = kt.title();
    const id = kt.edit({ title: 'Optimistic title' });
    expect(kt.title()).toBe('Optimistic title');
    reject(kt.store, id);
    expect(kt.title()).toBe(baseTitle); // reverted...
    // ...and listed with the change itself, so it can be written again.
    expect(kt.rejects().map((r) => r.change)).toEqual([{ title: 'Optimistic title' }]);
  });

  it('describes a refused change in the words of the app, not its audit label', () => {
    expect(describeRejectedChange({ done: true }, 'Write the docs')).toBe(
      'Marking "Write the docs" as done was not saved.'
    );
    expect(describeRejectedChange({ title: 'Ship' }, 'Write the docs')).toBe(
      'Renaming "Write the docs" to "Ship" was not saved.'
    );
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
