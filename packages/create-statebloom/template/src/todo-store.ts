// "Time-travel your todo app in ~20 lines" — the runnable pitch for StateBloom's kernel-lite tier.
// It adopts `createLocalStore` (an in-memory intent log, zero sync/Postgres/worker) and injects
// `@statebloom/view`'s real `signal`, so the projection is genuinely signals-reactive: a `computed`
// over `store.project(id)` re-runs on every `update`, with no manual subscription wiring. Time-travel
// (`projectionAt`) is free — the same append-only log a devtools panel could step through.
//
// It behaves exactly like StateBloom's own kernel-lite example, `examples/devtools-demo`'s
// `local-store-todo.ts`.
//
// The `Todo` entity type lives here, in the app, not the kernel (the store is generic over `V`).
import { asEntityId, type EntityId } from '@statebloom/core';
import { createLocalStore, type LocalStore } from '@statebloom/local-first';
import { computed, signal, type Computed } from '@statebloom/view';

/** A todo's overlayable value. Lives in the app, not the kernel (the store is generic over `V`). */
export interface Todo {
  readonly done: boolean;
  readonly title: string;
}

export interface TodoStore {
  /** The reactive, memoized done-flag — re-derives whenever an `update` changes the projection. */
  readonly done: Computed<boolean>;
  readonly store: LocalStore<Todo>;
  /** The reactive, memoized title — re-derives whenever an `update` changes the projection. */
  readonly title: Computed<string>;
  readonly todo: EntityId;
}

/** Build the demo todo store: create + update via `createLocalStore`, with signals-reactive reads. */
export function createTodoStore(): TodoStore {
  // Inject the real `signal` → `store.project(...)` reads are tracked, so the `computed`s below
  // re-run automatically on every `update`. Swap `signal` for nothing and reactivity moves to
  // `store.subscribe` — same store, no paradigm switch.
  const store = createLocalStore<Todo>({ signalFactory: signal });
  const todo = asEntityId('todo-write-docs');

  // In the local tier there is no server confirm/sync to advance `base`, so `project` overlays base
  // (∅ here) ⊕ the single most-recent intent — each `update` therefore carries the whole todo value,
  // reducer-style. (In the synced tier a confirmed edit hands off to base, so partial deltas compose.)
  store.update(todo, { title: 'Write the docs', done: false }); // create (one line, auto id/ts)
  store.update(todo, { title: 'Write the docs', done: true }); // mark done (latest intent wins)

  const title = computed(() => store.project(todo)?.value.title ?? '(none)');
  const done = computed(() => store.project(todo)?.value.done ?? false);

  return { store, todo, title, done };
}
