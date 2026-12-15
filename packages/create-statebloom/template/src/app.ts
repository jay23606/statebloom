// Mounts the scaffold demo components into index.html:
//   - `<sb-hello-counter>` — hello-counter.ts, a `defineView` click counter built on `signal`.
//   - `<sb-todo-view>` — a small `defineView` wrapper (defined right here) around todo-store.ts's
//     `createLocalStore` round-trip. `createTodoStore()` has no visual component of its own — this
//     view's `state()` factory builds one per element, and its `template()` reads the store's
//     `title`/`done` `computed`s, so the round-trip is actually rendered, not just constructed and
//     discarded. Reading a `computed` inside a `defineView` template subscribes the render to it,
//     exactly like the counter's `count()` above — no manual subscription wiring either way.
//   - `<sb-rename-title>` — rename-title.ts, the keyboard-and-focus example (focus entry and
//     return, Escape to cancel, `announce()` for the result), with its own accessibility test.
import { defineView, html, installUnregisteredElementCheck } from '@statebloom/view';
import { defineHelloCounter } from './hello-counter';
import { defineRenameTitle } from './rename-title';
import { createTodoStore } from './todo-store';

const TODO_VIEW_TAG = 'sb-todo-view';

function defineTodoView(tag: string = TODO_VIEW_TAG): CustomElementConstructor {
  return defineView({
    tag,
    state: () => createTodoStore(),
    template: ({ title, done }) => html`
      <p>${title()} — <strong>${done() ? 'done' : 'not done'}</strong></p>
    `,
  });
}

// `<sb-todo-view>` for TypeScript and the template diagnostics — the same declaration
// hello-counter.ts carries for its element, and for the same reason (see the comment there).
declare global {
  interface HTMLElementTagNameMap {
    'sb-todo-view': HTMLElement;
  }
}

// Dev-only safety net: because registration is explicit (below), forgetting a `defineX()`
// call — or a typo'd tag — renders as a silent empty box with no error. This installs a check that
// warns once in the console for any `sb-*` element in the DOM with no registered definition, so
// the mistake is discoverable. Dev-gated, so it tree-shakes out of your production build entirely.
if (import.meta.env.DEV) {
  installUnregisteredElementCheck();
}

// Registration is explicit and caller-driven (defineView, ADR-0006) — this module is the one
// "caller" the scaffold ships, run once at app startup.
defineHelloCounter();
defineTodoView();
defineRenameTitle();

// HMR: `hello-counter.ts` and `rename-title.ts` expose factories, so re-evaluating them after an
// edit only redefines the factory — nothing re-runs `defineView`. `@statebloom/vite-hmr` therefore
// leaves them as non-accepting modules and the update lands here, the module that calls the factories.
// Re-calling the fresh factory re-defines the same tag, which the runtime hot-swaps in place (live
// elements keep their state). An incompatible edit makes the runtime request a full reload.
if (import.meta.hot) {
  import.meta.hot.accept(['./hello-counter', './rename-title'], ([helloCounter, renameTitle]) => {
    helloCounter?.defineHelloCounter();
    renameTitle?.defineRenameTitle();
  });
}
