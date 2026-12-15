// The kernel-lite todo example: create + update through `createLocalStore`, signals-reactive
// projections with `@statebloom/view`'s real `signal`/`computed` (which the kernel's own
// `@statebloom/view`-free tests cannot exercise), and time-travel over the intent log.
import { describe, expect, it } from 'vitest';
import { createTodoStore } from './local-store-todo';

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
