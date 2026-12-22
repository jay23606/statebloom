// The demo custom element, `sb-kernel-todo`. Renders a kernel-backed todo: the viewed projection
// (live or a historical step), an optimistic-edit checkbox, confirm/reject controls wired to the
// fake server, the sync status line and the reject notice of `@statebloom/ui`, and a time-travel
// slider. `defineView`'s element is a signals renderer: the template reads the
// `createKernelTodoStore` computeds and re-renders on every change.
//
// A refused change is not lost: the reject notice lists it in the user's words with Retry, which
// writes `reject.change` again (a new pending write for the fake server) and then acknowledges the
// reject, and Discard, which acknowledges it.
//
// `defineKernelTodo()` is called once at module scope by TodoKernelField.tsx. That is a narrow
// demo-entry exception (registering and embedding one element for a demo entry point, not
// authoring a reusable library component; see define-view.ts's authoring rule).
import { rejectNotice } from '@statebloom/ui/reject-notice';
import { syncStatus, syncStatusState } from '@statebloom/ui/sync-status';
import { createRef, defineView, html, ref, signal } from '@statebloom/view';
import { confirm, reject } from './fake-server.js';
import { createKernelTodoStore, describeRejectedChange } from './kernel-store.js';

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
      // `undefined` = live (follow the latest projection); a number = viewing that historical step.
      const viewStep = signal<number | undefined>(undefined);
      // Where focus returns once the last reject notice is resolved.
      const checkbox = createRef<HTMLInputElement>();
      // The write the server answers next: the oldest one it has not answered.
      const oldestUnsettled = () =>
        kt.store.log.intents.find((it) => it.status === 'queued' || it.status === 'pending');
      return { checkbox, kt, oldestUnsettled, viewStep };
    },
    template: ({ checkbox, kt, oldestUnsettled, viewStep }) => {
      const step = viewStep();
      const total = kt.store.stepCount();
      const viewed = step === undefined ? undefined : kt.store.projectionAt(kt.todo, step);
      const viewedTitle = step === undefined ? kt.title() : (viewed?.value.title ?? '(none)');
      const viewedDone = step === undefined ? kt.done() : (viewed?.value.done ?? false);
      const hasPending = oldestUnsettled() !== undefined;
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
              ${ref(checkbox)}
              type="checkbox"
              data-testid="todo-done"
              .checked=${kt.done()}
              @change=${(event: Event) => {
                kt.edit({ done: (event.target as HTMLInputElement).checked });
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
                const next = oldestUnsettled();
                // The accepted write produces the revision after the one it was made against.
                if (next !== undefined) confirm(kt.store, next.id, next.expectedRevision + 1);
              }}
            >
              Confirm (server accepts)
            </button>
            <button
              type="button"
              data-testid="reject"
              ?disabled=${!hasPending}
              @click=${() => {
                const next = oldestUnsettled();
                if (next !== undefined) reject(kt.store, next.id);
              }}
            >
              Force reject (server refuses)
            </button>
          </div>
          ${syncStatus({
            // The fake server is in the page, so the demo is never offline.
            ...syncStatusState({ intents: kt.store.log.intents, online: true }),
            testId: 'sync-status',
          })}
          ${rejectNotice({
            describe: (r) => describeRejectedChange(r.change, kt.title()),
            reapply: (r) => kt.edit(r.change),
            rejects: kt.rejects(),
            returnFocus: () => checkbox.value,
            store: kt.store,
            testId: 'reject-notice',
          })}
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
