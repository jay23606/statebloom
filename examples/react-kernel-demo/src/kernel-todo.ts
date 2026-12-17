// The demo custom element, `sb-kernel-todo`. Renders a kernel-backed todo: the viewed projection
// (live or a historical step), an optimistic-edit checkbox, confirm/reject controls wired to the
// fake server, a reject notice, and a time-travel slider. `defineView`'s element is a signals
// renderer: the template reads the `createKernelTodoStore` computeds and re-renders on every
// change.
//
// `defineKernelTodo()` is called once at module scope by TodoKernelField.tsx. That is a narrow
// demo-entry exception (registering and embedding one element for a demo entry point, not
// authoring a reusable library component; see define-view.ts's authoring rule).
import type { IntentId } from '@statebloom/core';
import { defineView, html, signal } from '@statebloom/view';
import { confirm, reject } from './fake-server.js';
import { createKernelTodoStore } from './kernel-store.js';

export const KERNEL_TODO_TAG = 'sb-kernel-todo';

export function defineKernelTodo(
  tag: `${string}-${string}` = KERNEL_TODO_TAG
): CustomElementConstructor {
  // Guard so repeat factory calls (e.g. once per test) are a true no-op rather than tripping
  // `defineElement`'s collision default, which throws in dev/test. Same as member-picker-stage2.
  const existing = customElements.get(tag);
  if (existing) return existing;
  return defineView({
    tag,
    state: () => {
      const kt = createKernelTodoStore();
      const pending = signal<IntentId | undefined>(undefined);
      // `undefined` = live (follow the latest projection); a number = viewing that historical step.
      const viewStep = signal<number | undefined>(undefined);
      return { kt, pending, viewStep };
    },
    template: ({ kt, pending, viewStep }) => {
      const step = viewStep();
      const total = kt.store.stepCount();
      const viewed = step === undefined ? undefined : kt.store.projectionAt(kt.todo, step);
      const viewedTitle = step === undefined ? kt.title() : (viewed?.value.title ?? '(none)');
      const viewedDone = step === undefined ? kt.done() : (viewed?.value.done ?? false);
      const rejected = kt.rejectedLabel();
      const hasPending = pending() !== undefined;
      return html`
        <section data-testid="kernel-todo">
          <h2>Kernel-backed todo (createLocalStore)</h2>
          <p data-testid="todo-title">${viewedTitle}</p>
          <p>
            status ${step === undefined ? 'now' : `at step ${step}`}:
            <span data-testid="todo-done-view">${viewedDone ? 'done' : 'not done'}</span>
          </p>
          <label>
            <input
              type="checkbox"
              data-testid="todo-done"
              .checked=${kt.done()}
              @change=${(event: Event) => {
                pending.set(kt.edit({ done: (event.target as HTMLInputElement).checked }));
              }}
            />
            Mark done (optimistic write), currently
            <span data-testid="todo-done-state">${kt.done() ? 'done' : 'not done'}</span>
          </label>
          <div>
            <button
              type="button"
              data-testid="confirm"
              ?disabled=${!hasPending}
              @click=${() => {
                const id = pending();
                if (id !== undefined) {
                  confirm(kt.store, id);
                  pending.set(undefined);
                }
              }}
            >
              Confirm (server accepts)
            </button>
            <button
              type="button"
              data-testid="reject"
              ?disabled=${!hasPending}
              @click=${() => {
                const id = pending();
                if (id !== undefined) {
                  reject(kt.store, id);
                  pending.set(undefined);
                }
              }}
            >
              Force reject (server refuses)
            </button>
          </div>
          ${
            rejected
              ? html`<p data-testid="reject-notice" role="status">
                  A change was rejected and reverted — <code>${rejected}</code>. Nothing was lost
                  silently.
                </p>`
              : html``
          }
          <label>
            time-travel
            <input
              type="range"
              data-testid="time-travel"
              min="0"
              .max=${String(total)}
              .value=${String(step ?? total)}
              @input=${(event: Event) => {
                const v = Number((event.target as HTMLInputElement).value);
                viewStep.set(v >= total ? undefined : v);
              }}
            />
          </label>
        </section>
      `;
    },
  });
}
