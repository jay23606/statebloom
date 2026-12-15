// The kernel-lite todo example: create + update through `createLocalStore`, signals-reactive
// projections with `@statebloom/view`'s real `signal`/`computed`, and time-travel over the intent
// log. Mirrors devtools-demo's own local-store-todo.test.ts style/assertions, adapted only for this
// file's import path, so the scaffold's store behaves exactly like StateBloom's own example.
import { describe, expect, it } from 'vitest';
import { createTodoStore } from './todo-store.js';

describe('kernel-lite todo example', () => {
  it('creates then updates the todo, and the derived reads reflect the latest projection', () => {
    const { title, done } = createTodoStore();
    expect(title()).toBe('Write the docs');
    expect(done()).toBe(true);
  });

  it('is signals-reactive: a computed over the projection re-runs on the next update', () => {
    const { store, todo, done } = createTodoStore();
    expect(done()).toBe(true); // memoize the current value
    store.update(todo, { title: 'Write the docs', done: false }); // dispatch a new intent
    expect(done()).toBe(false); // the computed re-derived without any manual re-subscription
  });

  it('time-travels: an earlier step projects the pre-update value', () => {
    const { store, todo } = createTodoStore();
    // Two updates were applied in createTodoStore → step 1 is just after the create.
    expect(store.stepCount()).toBe(2);
    expect(store.projectionAt(todo, 1)?.value.done).toBe(false);
    expect(store.projectionAt(todo, 2)?.value.done).toBe(true);
  });
});
