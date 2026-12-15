// Property-based generalization of reducer-signal.test.ts's fixed-fixture coverage, following
// signals.property.test.ts's conventions: `fast-check` via a default import, and `numRuns` bounded
// per property (with the reason on each `fc.assert`) so the file stays well under a second in the
// unit suite.
//
// The invariant under test is the one AC5 names: a sequence of dispatches settles on exactly
// `actions.reduce(apply, initial)`. The interesting half is "order independence from scheduling" —
// it must hold whether the actions arrive one at a time, coalesced inside a `batch`, or enqueued
// re-entrantly by an effect that the drain's own commit woke. `apply` is deliberately
// non-commutative (`add` and `mul` interleaved), so any reordering, dropped re-entrant enqueue, or
// fold against the wrong model produces a different number rather than accidentally agreeing.
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { batch, effect } from './signals.js';
import { reducerSignal } from './reducer-signal.js';

type Act =
  | { readonly kind: 'add'; readonly v: number }
  | { readonly kind: 'mul'; readonly v: number };

interface Model {
  readonly n: number;
  readonly steps: number;
}

const INITIAL: Model = { n: 1, steps: 0 };

/** The pure fold under test. Always returns a fresh object, so every action is a genuine change
 * under the default `Object.is` — the `equals`-skip path is exercised by the unit suite instead,
 * and keeping it out of the way here means every action reliably wakes the observing effect. */
const applyAct = (m: Model, a: Act): Model =>
  a.kind === 'add' ? { n: m.n + a.v, steps: m.steps + 1 } : { n: m.n * a.v, steps: m.steps + 1 };

// Bounds chosen so a full run stays in exact-integer range: at most 6 steps x 3 actions, |mul| <= 3.
const actArb: fc.Arbitrary<Act> = fc.oneof(
  fc.record({ kind: fc.constant('add' as const), v: fc.integer({ min: -9, max: 9 }) }),
  fc.record({ kind: fc.constant('mul' as const), v: fc.integer({ min: -3, max: 3 }) })
);

describe('property: a dispatch sequence equals actions.reduce(apply, initial)', () => {
  it('holds for arbitrary sequences of plain top-level dispatches, after every action', () => {
    fc.assert(
      fc.property(fc.array(actArb, { minLength: 0, maxLength: 20 }), (actions) => {
        const [state, dispatch] = reducerSignal<Model, Act>(INITIAL, applyAct);
        const seen: Act[] = [];
        for (const a of actions) {
          dispatch(a);
          seen.push(a);
          expect(state.peek()).toEqual(seen.reduce(applyAct, INITIAL));
        }
        expect(state.peek()).toEqual(actions.reduce(applyAct, INITIAL));
      }),
      // 100 runs x <=20 actions is the cheapest property here (no reactive graph is built), so it
      // gets the larger budget of the two.
      { numRuns: 100 }
    );
  });
});

// A step is either:
//   - `eager`:   one top-level dispatch, plus 0-2 follow-on actions that an observing effect
//                dispatches re-entrantly when the drain's own commit wakes it. Those follow-ons
//                exercise the draining state (enqueue into the in-flight drain) and the
//                per-action commit (which is what wakes the effect at all).
//   - `batched`: 1-3 top-level dispatches inside one `batch()`, exercising batch coalescing.
//
// Batched steps deliberately stage no follow-ons. Inside a `batch` each dispatch's drain finishes
// before notification is flushed, so the effect would be woken with no drain in flight — and an
// effect that reads the state and dispatches in that position is a genuine self-write cycle, which
// correctly throws. That interaction is asserted directly in the unit suite; here it would only be
// noise.
type Step =
  | { readonly action: Act; readonly followOns: readonly Act[]; readonly mode: 'eager' }
  | { readonly actions: readonly Act[]; readonly mode: 'batched' };

const stepArb: fc.Arbitrary<Step> = fc.oneof(
  fc.record({
    mode: fc.constant('eager' as const),
    action: actArb,
    followOns: fc.array(actArb, { minLength: 0, maxLength: 2 }),
  }),
  fc.record({
    mode: fc.constant('batched' as const),
    actions: fc.array(actArb, { minLength: 1, maxLength: 3 }),
  })
);

describe('property: the fold is independent of how the dispatches were scheduled', () => {
  it('an arbitrary mix of eager, batched and effect-originated dispatches settles on the same reduce() as the flattened action sequence, after every step', () => {
    fc.assert(
      fc.property(fc.array(stepArb, { minLength: 1, maxLength: 6 }), (steps) => {
        const [state, dispatch] = reducerSignal<Model, Act>(INITIAL, applyAct);

        // Follow-ons staged by the driver for the next top-level dispatch. The effect consumes them
        // exactly once, on the first commit it observes; subsequent commits (from the follow-ons
        // themselves) find the stage empty and do nothing, so the expansion terminates.
        let staged: readonly Act[] = [];
        const dispose = effect(() => {
          state(); // subscribe, so the drain's per-action commit wakes this effect
          const pending = staged;
          if (pending.length === 0) return;
          staged = [];
          for (const f of pending) dispatch(f);
        });

        // The oracle: the flat order the actions must be folded in. A follow-on is enqueued while
        // its parent's commit is being notified, so FIFO puts it immediately after its parent.
        const flat: Act[] = [];

        for (const step of steps) {
          if (step.mode === 'eager') {
            staged = step.followOns;
            dispatch(step.action);
            flat.push(step.action, ...step.followOns);
          } else {
            staged = [];
            batch(() => {
              for (const a of step.actions) dispatch(a);
            });
            flat.push(...step.actions);
          }
          expect(state.peek()).toEqual(flat.reduce(applyAct, INITIAL));
        }

        expect(state.peek()).toEqual(flat.reduce(applyAct, INITIAL));
        dispose();
      }),
      // Lower than the property above: each run builds a real effect and drives re-entrant drains,
      // so it is the more expensive of the two. 60 matches signals.property.test.ts's graph-building
      // properties.
      { numRuns: 60 }
    );
  });
});
