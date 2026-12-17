// @vitest-environment happy-dom
// A signal read while lit-html commits a `defineView` template (a lazy directive callback, a custom
// directive's `render`, a `ref` callback) is a dependency of the view whether or not `schedule`
// defers the commit. Every behaviour runs with and without a deferring scheduler: both must track
// the same reads.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, freshTag as statebloomFreshTag, mountElement } from '@statebloom/testing';
import { html } from 'lit-html';
import { Directive, directive } from 'lit-html/directive.js';
import { choose } from 'lit-html/directives/choose.js';
import { guard } from 'lit-html/directives/guard.js';
import { join } from 'lit-html/directives/join.js';
import { map } from 'lit-html/directives/map.js';
import { repeat } from 'lit-html/directives/repeat.js';
import { when } from 'lit-html/directives/when.js';
import { defineView } from './define-view.js';
import type { UpdateScheduler } from './reactive-controller.js';
import { batch, inspectNode, signal } from './signals.js';
import { keyedRepeat, ref } from './template-directives.js';

const freshTag = (): `${string}-${string}` => statebloomFreshTag('sb-test-commit-tracking');

afterEach(cleanup);

interface Mode {
  readonly name: string;
  readonly schedule: UpdateScheduler | undefined;
}

// The scheduling seam the `keyedRepeat` tracking test uses: the commit runs in a microtask.
const MODES: readonly Mode[] = [
  { name: 'unscheduled', schedule: undefined },
  { name: 'scheduled', schedule: (flush) => queueMicrotask(flush) },
];

/** Resolves after every commit queued so far has run (microtasks run in order). */
const settle = (): Promise<void> => new Promise((resolve) => queueMicrotask(resolve));

class ReadOnCommitDirective extends Directive {
  render(read: () => string): string {
    return read();
  }
}
/** A directive whose `render()` (run by lit-html during the commit) calls `read`. */
const readOnCommit = directive(ReadOnCommitDirective);

interface DirectiveCase {
  /** The callback runs while `template()` runs, not during the commit. */
  readonly callsBackInTemplate?: true;
  readonly name: string;
  /** Builds a template part that calls `read` only inside the directive's callback, once per
   * commit, and renders its result as text. */
  readonly view: (read: () => string) => unknown;
}

// `when` and `choose` call their callbacks while `template()` runs; every other case runs its
// callback during lit-html's commit.
const CASES: readonly DirectiveCase[] = [
  {
    name: 'when',
    callsBackInTemplate: true,
    view: (read) => when(true, () => html`<b>${read()}</b>`),
  },
  {
    name: 'choose',
    callsBackInTemplate: true,
    view: (read) => choose('a', [['a', () => html`<b>${read()}</b>`]]),
  },
  // A fresh dependency on every render, so the callback runs on every commit; the unchanged
  // dependency case is the `guard` suite below.
  { name: 'guard', view: (read) => guard([{}], () => html`<b>${read()}</b>`) },
  {
    name: 'repeat',
    view: (read) =>
      repeat(
        [0],
        (n) => n,
        () => html`<b>${read()}</b>`
      ),
  },
  { name: 'map', view: (read) => map([0], () => html`<b>${read()}</b>`) },
  { name: 'join', view: (read) => join(['', ''], () => read()) },
  { name: 'a custom directive', view: (read) => readOnCommit(read) },
  {
    name: 'a ref callback',
    view: (read) =>
      html`<b
        ${ref((node) => {
          if (node !== undefined) node.textContent = read();
        })}
      ></b>`,
  },
];

interface Probe {
  /** Commits, counted by a controller's `hostUpdated`. */
  commits: number;
  readonly el: HTMLElement;
  /** `template()` runs. */
  renders: number;
}

interface Delta {
  readonly commits: number;
  readonly renders: number;
}

async function mountView(mode: Mode, view: () => unknown): Promise<Probe> {
  const tag = freshTag();
  const counts = { renders: 0, commits: 0 };
  defineView({
    tag,
    ...(mode.schedule === undefined ? {} : { schedule: mode.schedule }),
    state: (_props, host) => {
      host.addController({
        hostUpdated: () => {
          counts.commits += 1;
        },
      });
      return {};
    },
    template: () => {
      counts.renders += 1;
      return html`<p>${view()}</p>`;
    },
  });
  const probe: Probe = Object.assign(counts, { el: document.createElement(tag) });
  mountElement(probe.el, { parent: document.body });
  await settle();
  return probe;
}

/** Run `write`, let any deferred commit land, and report how many renders and commits it caused. */
async function change(probe: Probe, write: () => void): Promise<Delta> {
  const renders = probe.renders;
  const commits = probe.commits;
  write();
  await settle();
  return { renders: probe.renders - renders, commits: probe.commits - commits };
}

const text = (probe: Probe): string => probe.el.textContent?.replaceAll(/\s+/g, '') ?? '';

const ONE: Delta = { renders: 1, commits: 1 };
const NONE: Delta = { renders: 0, commits: 0 };

describe.each(MODES)('defineView commit tracking ($name)', (mode) => {
  describe.each(CASES)('a signal read only inside $name', ({ view, callsBackInTemplate }) => {
    it('re-renders once with the new value when the signal changes', async () => {
      const s = signal('A');
      const probe = await mountView(mode, () => view(() => s()));
      expect(text(probe)).toBe('A');

      expect(await change(probe, () => s.set('B'))).toEqual(ONE);
      expect(text(probe)).toBe('B');
    });

    it('re-renders once when the signal is also read by template()', async () => {
      const s = signal('A');
      const probe = await mountView(mode, () => [s().toLowerCase(), view(() => s())]);
      expect(text(probe)).toBe('aA');

      expect(await change(probe, () => s.set('B'))).toEqual(ONE);
      expect(text(probe)).toBe('bB');
    });

    it('drops a signal the callback no longer reads', async () => {
      const pick = signal(true);
      const a = signal('A');
      const b = signal('B');
      const probe = await mountView(mode, () => view(() => (pick() ? a() : b())));
      expect(text(probe)).toBe('A');

      expect(await change(probe, () => pick.set(false))).toEqual(ONE);
      expect(text(probe)).toBe('B');
      expect(await change(probe, () => a.set('A2'))).toEqual(NONE);
      expect(inspectNode(a)?.dependents).toHaveLength(0);
      expect(await change(probe, () => b.set('B2'))).toEqual(ONE);
      expect(text(probe)).toBe('B2');
    });

    it('keeps a change made between template() and the commit, without rendering twice', async () => {
      const outer = signal(0);
      const s = signal('A');
      const probe = await mountView(mode, () => [outer(), view(() => s())]);
      expect(text(probe)).toBe('0A');

      // Unscheduled, each write commits on its own. Scheduled, `outer`'s template run has not
      // committed yet when `s` changes, and the one deferred commit shows both; a read made while
      // `template()` runs re-runs it, as any template read does.
      const delta = await change(probe, () => {
        outer.set(1);
        s.set('B');
      });
      const scheduled = { renders: callsBackInTemplate === true ? 2 : 1, commits: 1 };
      expect(delta).toEqual(mode.schedule === undefined ? { renders: 2, commits: 2 } : scheduled);
      expect(text(probe)).toBe('1B');
      // The deferred commit's read is tracked from then on.
      expect(await change(probe, () => s.set('C'))).toEqual(ONE);
      expect(text(probe)).toBe('1C');
    });

    it('stops tracking on disconnect', async () => {
      const s = signal('A');
      const probe = await mountView(mode, () => view(() => s()));
      expect(inspectNode(s)?.dependents).toHaveLength(1);

      probe.el.remove();
      expect(await change(probe, () => s.set('B'))).toEqual(NONE);
      expect(inspectNode(s)?.dependents).toHaveLength(0);
      expect(text(probe)).toBe('A');
    });

    it('re-renders once when used inside a keyedRepeat row', async () => {
      const rows = [
        { id: 'a', name: signal('A') },
        { id: 'b', name: signal('B') },
      ];
      const probe = await mountView(
        mode,
        () =>
          html`<ul>
            ${keyedRepeat(
              rows,
              (row) => row.id,
              (row) => html`<li>${view(() => row.name())}</li>`
            )}
          </ul>`
      );
      expect(text(probe)).toBe('AB');

      expect(await change(probe, () => rows[1]!.name.set('B2'))).toEqual(ONE);
      expect(text(probe)).toBe('AB2');
    });
  });

  it('tracks a read nested in several lazy directive callbacks', async () => {
    const s = signal('A');
    const probe = await mountView(mode, () =>
      when(true, () =>
        map(
          [0],
          () =>
            html`${guard([{}], () =>
              repeat(
                [0],
                (n) => n,
                () => html`<b>${readOnCommit(() => s())}</b>`
              )
            )}`
        )
      )
    );
    expect(text(probe)).toBe('A');

    expect(await change(probe, () => s.set('B'))).toEqual(ONE);
    expect(text(probe)).toBe('B');
    probe.el.remove();
    expect(inspectNode(s)?.dependents).toHaveLength(0);
  });

  it('batches writes to several commit-read signals into one render', async () => {
    const a = signal('A');
    const b = signal('B');
    const probe = await mountView(mode, () => [
      map([0], () => html`<b>${a()}</b>`),
      map([0], () => html`<b>${b()}</b>`),
    ]);
    expect(text(probe)).toBe('AB');

    expect(
      await change(probe, () =>
        batch(() => {
          a.set('A2');
          b.set('B2');
        })
      )
    ).toEqual(ONE);
    expect(text(probe)).toBe('A2B2');
  });

  // `guard` runs its callback only when its dependency changes, so a signal read inside it is a
  // dependency of the commit that ran the callback, and only of that one. Its change re-renders
  // once; that commit skips the callback, so the DOM keeps the guarded value and the signal is no
  // longer a dependency. A change to the guard's own dependency runs the callback again.
  describe('a signal read inside guard while its dependency is unchanged', () => {
    it('re-renders once, keeps the guarded value and drops the signal', async () => {
      const dep = signal(0);
      const s = signal('A');
      const probe = await mountView(mode, () => guard([dep()], () => html`<b>${s()}</b>`));
      expect(text(probe)).toBe('A');

      expect(await change(probe, () => s.set('B'))).toEqual(ONE);
      expect(text(probe)).toBe('A');
      expect(await change(probe, () => s.set('C'))).toEqual(NONE);
      expect(inspectNode(s)?.dependents).toHaveLength(0);

      expect(await change(probe, () => dep.set(1))).toEqual(ONE);
      expect(text(probe)).toBe('C');
      expect(await change(probe, () => s.set('D'))).toEqual(ONE);
      expect(text(probe)).toBe('C');
    });
  });
});
