// The kernel-lite todo example: create + update through `createLocalStore`, signals-reactive
// projections with `@statebloom/view`'s real `signal`/`computed`, and time-travel over the intent
// log. Mirrors devtools-demo's own local-store-todo.test.ts style/assertions, adapted only for this
// file's import path, so the scaffold's store behaves exactly like StateBloom's own example. The
// last test answers the writes as a server would, with `store.resolve`, and gets a conflict.
// The docs site's Local-first data guide prints the code between the docgen-example markers.
import { listConflicts } from '@statebloom/local-first';
import { describe, expect, it } from 'vitest';
import { createTodoStore } from './todo-store.js';

describe('kernel-lite todo example', () => {
  it('creates then updates the todo, and the derived reads reflect the latest projection', () => {
    const { title, done } = createTodoStore();
    expect(title()).toBe('Write the docs');
    expect(done()).toBe(true);
  });

  // docgen-example:start reactive
  it('is signals-reactive: a computed over the projection re-runs on the next update', () => {
    const { store, todo, done } = createTodoStore();
    expect(done()).toBe(true); // memoize the current value
    store.update(todo, { title: 'Write the docs', done: false }); // dispatch a new intent
    expect(done()).toBe(false); // the computed re-derived without any manual re-subscription
  });
  // docgen-example:end reactive

  it('time-travels: an earlier step projects the pre-update value', () => {
    const { store, todo } = createTodoStore();
    // Two updates were applied in createTodoStore → step 1 is just after the create.
    expect(store.stepCount()).toBe(2);
    expect(store.projectionAt(todo, 1)?.value.done).toBe(false);
    expect(store.projectionAt(todo, 2)?.value.done).toBe(true);
  });

  // docgen-example:start conflict
  it('surfaces a conflict: the write stops showing and is kept for the user to decide', () => {
    const { store, title, done } = createTodoStore();
    const [create, markDone] = store.log.intents;
    if (create === undefined || markDone === undefined) throw new Error('expected two writes');

    // The server stores the create at revision 1. The second write, made against revision 1, is
    // sent next.
    store.resolve(create.id, { type: 'ack', serverRevision: 1, rebaseSiblings: true });
    // Someone else renamed the todo first (revision 2), so the server refuses the stale write.
    store.resolve(markDone.id, {
      type: 'conflict',
      currentRevision: 2,
      currentValue: { title: 'Write the guide', done: false },
    });

    // The projection is back to the last acknowledged row: the refused write no longer shows.
    expect(title()).toBe('Write the docs');
    expect(done()).toBe(false);
    // The conflict is recorded with the fields that differ from the server's row.
    const [conflict] = listConflicts(store.log);
    expect(conflict?.revisionGap).toBe(1);
    expect(conflict?.fields).toEqual([
      { field: 'title', attempted: 'Write the docs', current: 'Write the guide' },
      { field: 'done', attempted: true, current: false },
    ]);
  });
  // docgen-example:end conflict
});
