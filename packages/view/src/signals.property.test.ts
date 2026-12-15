// Property-based generalization of signals.test.ts's fixed-fixture coverage. signals.test.ts proves
// each invariant with hand-picked graphs (one diamond, one lazy computed, one batch, one cleanup
// sequence, two direct self-reference cycles); this file proves the same invariants hold over
// arbitrary generated dependency DAGs and update sequences, not just the hand-picked shapes.
// `numRuns` is bounded per property (see the comment on each `fc.assert`) so the whole file adds
// well under a second to the unit suite.
import { describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import type { Computed, Signal } from './signals.js';
import {
  ReactiveCycleError,
  batch,
  computed,
  effect,
  onCleanup,
  signal,
  untrack,
} from './signals.js';

// ── shared DAG-building helpers ─────────────────────────────────────────────
//
// A graph is `nSignals` leaf signals (index [0, nSignals)) followed by `nComputed` computed nodes
// (index [nSignals, nSignals+nComputed)), each summing a non-empty subset of strictly earlier node
// indices. "Strictly earlier" is what makes the graph acyclic by construction — arbitrary in shape
// (fan-in, fan-out, diamonds, chains), not just the hand-picked diamond in signals.test.ts.

interface DagShape {
  readonly nComputed: number;
  readonly nSignals: number;
  readonly sourcesPerComputed: ReadonlyArray<ReadonlyArray<number>>;
}

/** Turns raw generated integers into valid, guaranteed-acyclic source-index lists: node `nSignals +
 * i` may only reference indices in `[0, nSignals + i)`, so every reference points strictly earlier. */
function buildDagShape(
  nSignals: number,
  nComputed: number,
  rawSources: ReadonlyArray<ReadonlyArray<number>>
): DagShape {
  const sourcesPerComputed: number[][] = [];
  for (let i = 0; i < nComputed; i++) {
    const nodeIndex = nSignals + i; // number of valid (strictly earlier) predecessors
    const raw = rawSources[i] ?? [0];
    const idxSet = new Set(raw.map((r) => r % nodeIndex));
    sourcesPerComputed.push([...idxSet]);
  }
  return { nSignals, nComputed, sourcesPerComputed };
}

const dagArb = fc
  .record({
    nSignals: fc.integer({ min: 1, max: 3 }),
    nComputed: fc.integer({ min: 1, max: 4 }),
  })
  .chain(({ nSignals, nComputed }) =>
    fc.record({
      nSignals: fc.constant(nSignals),
      nComputed: fc.constant(nComputed),
      rawSources: fc.array(fc.array(fc.nat(1000), { minLength: 1, maxLength: 3 }), {
        minLength: nComputed,
        maxLength: nComputed,
      }),
    })
  )
  .map(({ nSignals, nComputed, rawSources }) => buildDagShape(nSignals, nComputed, rawSources));

/** Builds the real reactive graph (actual signal()/computed() nodes) for a DagShape. */
function buildRealGraph(
  shape: DagShape,
  initialValues: ReadonlyArray<number>
): { nodes: ReadonlyArray<() => number>; signals: ReadonlyArray<Signal<number>> } {
  const signals: Signal<number>[] = [];
  const nodes: Array<() => number> = [];
  for (let i = 0; i < shape.nSignals; i++) {
    const s = signal(initialValues[i] ?? 0);
    signals.push(s);
    nodes.push(s);
  }
  for (let i = 0; i < shape.nComputed; i++) {
    const srcIdx = shape.sourcesPerComputed[i] ?? [];
    const localNodes = nodes; // stable reference captured per node, not re-read after push
    const c: Computed<number> = computed(() =>
      srcIdx.reduce((sum, idx) => sum + (localNodes[idx]?.() ?? 0), 0)
    );
    nodes.push(c);
  }
  return { nodes, signals };
}

/** Pure, non-reactive re-derivation of every node's value from raw signal values — the oracle a
 * glitch (or any consistency bug) would disagree with. */
function shadowEval(shape: DagShape, signalValues: ReadonlyArray<number>): ReadonlyArray<number> {
  const values: number[] = [...signalValues];
  for (let i = 0; i < shape.nComputed; i++) {
    const srcIdx = shape.sourcesPerComputed[i] ?? [];
    values.push(srcIdx.reduce((sum, idx) => sum + (values[idx] ?? 0), 0));
  }
  return values;
}

const writeArb = fc.record({ sigRaw: fc.nat(1000), value: fc.integer({ min: -50, max: 50 }) });
const stepArb = fc.record({
  batched: fc.boolean(),
  writes: fc.array(writeArb, { minLength: 1, maxLength: 3 }),
});
const stepsArb = fc.array(stepArb, { minLength: 1, maxLength: 6 });
const initValuesArb = fc.array(fc.integer({ min: -50, max: 50 }), { minLength: 1, maxLength: 3 });

describe('property: glitch-freedom & consistency over arbitrary dependency DAGs', () => {
  it('the sink node always equals a pure re-derivation from current signal values, after every write step (batched or eager), for arbitrary DAG shapes and update sequences', () => {
    fc.assert(
      fc.property(dagArb, initValuesArb, stepsArb, (shape, initRaw, steps) => {
        const initialValues = Array.from(
          { length: shape.nSignals },
          (_, i) => initRaw[i % initRaw.length] ?? 0
        );
        const { nodes, signals } = buildRealGraph(shape, initialValues);
        const sinkIndex = shape.nSignals + shape.nComputed - 1;
        const sink = nodes[sinkIndex];
        if (!sink) throw new Error('unreachable: sink always exists for nComputed >= 1');

        let seenCount = 0;
        let lastSeen: number | undefined;
        const dispose = effect(() => {
          lastSeen = sink();
          seenCount++;
        });

        const shadowSignalValues = [...initialValues];
        let expected = shadowEval(shape, shadowSignalValues)[sinkIndex];
        expect(lastSeen).toBe(expected);

        for (const step of steps) {
          const before = seenCount;
          const applyWrites = (): void => {
            for (const w of step.writes) {
              const sigIdx = w.sigRaw % shape.nSignals;
              signals[sigIdx]?.set(w.value);
              shadowSignalValues[sigIdx] = w.value;
            }
          };
          if (step.batched || step.writes.length > 1) {
            batch(applyWrites);
          } else {
            applyWrites();
          }

          expected = shadowEval(shape, shadowSignalValues)[sinkIndex];
          // A direct read is always correct regardless of whether any effect observes it.
          expect(sink()).toBe(expected);
          // If the effect fired this step, what it saw must be the same fully-settled value —
          // never an inconsistent intermediate combination of old/new source values (glitch).
          if (seenCount > before) expect(lastSeen).toBe(expected);
          // Batch atomicity, folded into the same walk: a write group (batched or not) triggers
          // the sink's effect at most once, never once per underlying write.
          expect(seenCount - before).toBeLessThanOrEqual(1);
        }

        dispose();
      }),
      { numRuns: 60 }
    );
  });
});

describe('property: computed laziness / DIRTY-CHECK consistency', () => {
  it('never recomputes without being read, and recomputes at most once per read even after several intervening writes', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -100, max: 100 }),
        fc.array(
          fc.oneof(
            fc.record({
              kind: fc.constant('write' as const),
              value: fc.integer({ min: -100, max: 100 }),
            }),
            fc.record({ kind: fc.constant('read' as const) })
          ),
          { minLength: 0, maxLength: 30 }
        ),
        (initial, ops) => {
          const s = signal(initial);
          const spy = vi.fn(() => s() * 2);
          const c = computed(spy);
          expect(spy).not.toHaveBeenCalled(); // pull-based: creating it does no work

          let current = initial;
          let dirty = false; // a write landed since the last read (lazy: doesn't recompute yet)
          let hasReadOnce = false;
          let expectedCalls = 0;

          for (const op of ops) {
            if (op.kind === 'write') {
              if (!Object.is(op.value, current)) {
                current = op.value;
                dirty = true;
              }
              s.set(op.value);
            } else {
              if (!hasReadOnce || dirty) {
                expectedCalls += 1;
                dirty = false;
                hasReadOnce = true;
              }
              expect(c()).toBe(current * 2);
              expect(spy).toHaveBeenCalledTimes(expectedCalls);
            }
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});

describe('property: batch atomicity', () => {
  it('a batch touching any number of sources flushes the shared join at most once, and never leaves it at a stale value', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 4 }), // nSources feeding independent branches into one join
        fc.array(fc.integer({ min: -50, max: 50 }), { minLength: 2, maxLength: 4 }), // initial values
        fc.array(
          fc.record({
            // each round selects a non-empty subset of sources (by raw indices) and writes each
            // 1-3 times inside a single batch — only the last write per source should matter.
            touches: fc.array(
              fc.record({ srcRaw: fc.nat(1000), value: fc.integer({ min: -50, max: 50 }) }),
              { minLength: 1, maxLength: 6 }
            ),
          }),
          { minLength: 1, maxLength: 5 }
        ),
        (nSources, initRaw, rounds) => {
          const initial = Array.from(
            { length: nSources },
            (_, i) => initRaw[i % initRaw.length] ?? 0
          );
          const sources = initial.map((v) => signal(v));
          const branches = sources.map((src) => computed(() => src() * 2 + 1));
          const join = computed(() => branches.reduce((sum, b) => sum + b(), 0));

          let runs = 0;
          let lastJoin: number | undefined;
          const dispose = effect(() => {
            lastJoin = join();
            runs++;
          });
          expect(runs).toBe(1);

          const current = [...initial];
          const shadowJoin = (): number => current.reduce((sum, v) => sum + (v * 2 + 1), 0);
          expect(lastJoin).toBe(shadowJoin());

          for (const round of rounds) {
            const before = runs;
            const beforeJoin = shadowJoin();
            batch(() => {
              for (const touch of round.touches) {
                const idx = touch.srcRaw % nSources;
                sources[idx]?.set(touch.value);
                current[idx] = touch.value;
              }
            });
            const afterJoin = shadowJoin();
            expect(join()).toBe(afterJoin);
            // Atomicity: however many writes landed in the batch, at most one flush.
            expect(runs - before).toBeLessThanOrEqual(1);
            // The join only actually re-notified the effect if its value truly changed.
            expect(runs - before).toBe(afterJoin === beforeJoin ? 0 : 1);
            if (runs > before) expect(lastJoin).toBe(afterJoin);
          }

          dispose();
        }
      ),
      { numRuns: 60 }
    );
  });
});

describe('property: effect cleanup ordering', () => {
  interface RunSpec {
    readonly hasReturn: boolean;
    readonly numOnCleanups: number;
  }
  const runSpecArb = fc.record({
    numOnCleanups: fc.integer({ min: 0, max: 3 }),
    hasReturn: fc.boolean(),
  });
  const specsArb = fc.array(runSpecArb, { minLength: 1, maxLength: 8 });

  it('onCleanup()-registered cleanups always fire in registration order, before the returned cleanup, before the next run, and on dispose — for arbitrary per-run registration patterns', () => {
    fc.assert(
      fc.property(specsArb, (specs: readonly RunSpec[]) => {
        const a = signal(0);
        const events: string[] = [];

        const dispose = effect(() => {
          const v = a();
          const spec = specs[v];
          if (!spec) return undefined;
          for (let k = 0; k < spec.numOnCleanups; k++) {
            onCleanup(() => events.push(`cleanup:${v}:${k}`));
          }
          return spec.hasReturn ? () => events.push(`returned:${v}`) : undefined;
        });

        for (let v = 1; v < specs.length; v++) a.set(v);

        const expected: string[] = [];
        for (let r = 0; r < specs.length - 1; r++) {
          const spec = specs[r];
          if (!spec) continue;
          for (let k = 0; k < spec.numOnCleanups; k++) expected.push(`cleanup:${r}:${k}`);
          if (spec.hasReturn) expected.push(`returned:${r}`);
        }
        expect(events).toEqual(expected);

        dispose();
        const last = specs.length - 1;
        const lastSpec = specs[last];
        if (lastSpec) {
          for (let k = 0; k < lastSpec.numOnCleanups; k++) expected.push(`cleanup:${last}:${k}`);
          if (lastSpec.hasReturn) expected.push(`returned:${last}`);
        }
        expect(events).toEqual(expected);
      }),
      { numRuns: 60 }
    );
  });
});

describe('property: untrack does not subscribe', () => {
  it('a write to a signal read only inside untrack() never triggers a re-run, for arbitrary tracked/untracked partitions and write orders', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 5 }),
        fc.array(fc.boolean(), { minLength: 2, maxLength: 5 }),
        fc.array(fc.integer({ min: -50, max: 50 }), { minLength: 2, maxLength: 5 }),
        fc.array(fc.record({ idxRaw: fc.nat(1000), value: fc.integer({ min: -50, max: 50 }) }), {
          minLength: 0,
          maxLength: 20,
        }),
        (nSignals, trackedFlagsRaw, initRaw, writes) => {
          const trackedFlags = Array.from(
            { length: nSignals },
            (_, i) => trackedFlagsRaw[i % trackedFlagsRaw.length] ?? false
          );
          const initial = Array.from(
            { length: nSignals },
            (_, i) => initRaw[i % initRaw.length] ?? 0
          );
          const sigs = initial.map((v) => signal(v));
          const current = [...initial];

          let runs = 0;
          effect(() => {
            runs++;
            for (let i = 0; i < nSignals; i++) {
              const sig = sigs[i];
              if (!sig) continue;
              if (trackedFlags[i]) sig();
              else untrack(() => sig());
            }
          });
          expect(runs).toBe(1);

          let expectedRuns = 1;
          for (const w of writes) {
            const idx = w.idxRaw % nSignals;
            const before = current[idx];
            const changed = before === undefined ? true : !Object.is(w.value, before);
            sigs[idx]?.set(w.value);
            current[idx] = w.value;
            if (changed && trackedFlags[idx]) expectedRuns++;
            expect(runs).toBe(expectedRuns);
          }
        }
      ),
      { numRuns: 80 }
    );
  });
});

describe('property: cycle detection (direct self-reference) always throws ReactiveCycleError, never hangs', () => {
  it('an effect that writes to a signal it also reads throws ReactiveCycleError regardless of how many unrelated signals it reads first', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 5 }),
        // Excludes 0: `s.set(s() + 0)` is a legitimate no-op write (Object.is-equal to the
        // current value), which short-circuits before the reentrancy guard — same as any other
        // redundant external write, not a cycle. Only a write that actually changes the value
        // is the self-reference case the guard exists for.
        fc.integer({ min: -50, max: 50 }).filter((v) => v !== 0),
        (nUnrelated, writeValue) => {
          const unrelated = Array.from({ length: nUnrelated }, () => signal(0));
          const s = signal(0);
          expect(() =>
            effect(() => {
              for (const u of unrelated) u();
              s.set(s() + writeValue);
            })
          ).toThrow(ReactiveCycleError);
        }
      ),
      { numRuns: 30 }
    );
  });

  it('a computed that reads itself throws ReactiveCycleError regardless of how many unrelated computeds it reads first', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 5 }), (nUnrelated) => {
        const unrelated = Array.from({ length: nUnrelated }, () => computed(() => 1));
        // `computed()` is lazy — the closure captures `c` but doesn't invoke it until first read,
        // by which point `c` is assigned; matches signals.test.ts's existing self-reference test.
        const c: Computed<number> = computed(() => {
          let sum = 0;
          for (const u of unrelated) sum += u();
          return sum + c() + 1;
        });
        expect(() => c()).toThrow(ReactiveCycleError);
      }),
      { numRuns: 30 }
    );
  });

  // An indirect cycle across two computeds throws ReactiveCycleError rather than overflowing the
  // stack (`RangeError: Maximum call stack size exceeded`). A guard that only catches a reaction
  // reading itself misses A (mid-recompute) re-entering its own recompute via B; the `computing`
  // on-stack flag catches the mutual case.
  it('an indirect (mutual) cycle across two or more computeds throws ReactiveCycleError, never stack-overflows', () => {
    // `let` (not `const`) is required: `b`'s closure must capture `a` before `a` is assigned,
    // since the two are mutually circular — computed() being lazy means neither closure runs
    // until first read, by which point both are assigned.
    // oxlint-disable-next-line prefer-const
    let a: Computed<number>;
    const b: Computed<number> = computed(() => a() + 1);
    a = computed(() => b() + 1);
    expect(() => a()).toThrow(ReactiveCycleError);
  });
});

describe('property: disposal safety under interleaved dispose/update', () => {
  it('a disposed effect never runs again, live effects stay consistent, and nothing throws, for arbitrary interleavings of writes and disposals', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 4 }),
        fc.integer({ min: 2, max: 5 }),
        fc.array(fc.integer({ min: -50, max: 50 }), { minLength: 2, maxLength: 4 }),
        fc.array(
          fc.oneof(
            fc.record({
              kind: fc.constant('write' as const),
              sigRaw: fc.nat(1000),
              value: fc.integer({ min: -50, max: 50 }),
            }),
            fc.record({ kind: fc.constant('dispose' as const), effRaw: fc.nat(1000) })
          ),
          { minLength: 0, maxLength: 25 }
        ),
        (nSignals, nEffects, initRaw, ops) => {
          const initial = Array.from(
            { length: nSignals },
            (_, i) => initRaw[i % initRaw.length] ?? 0
          );
          const sigs = initial.map((v) => signal(v));
          const current = [...initial];

          const runCounts: number[] = new Array(nEffects).fill(0) as number[];
          const lastValues: number[] = new Array(nEffects).fill(Number.NaN) as number[];
          const disposers: Array<() => void> = [];
          const disposed: boolean[] = new Array(nEffects).fill(false) as boolean[];
          const runCountAtDispose: Array<number | undefined> = new Array(nEffects).fill(
            undefined
          ) as Array<number | undefined>;

          const expectedSum = (upto: number): number =>
            current.slice(0, upto + 1).reduce((a, b) => a + b, 0);

          for (let e = 0; e < nEffects; e++) {
            const upto = e % nSignals;
            disposers.push(
              effect(() => {
                let sum = 0;
                for (let i = 0; i <= upto; i++) sum += sigs[i]?.() ?? 0;
                runCounts[e] = (runCounts[e] ?? 0) + 1;
                lastValues[e] = sum;
              })
            );
          }
          for (let e = 0; e < nEffects; e++) {
            expect(runCounts[e]).toBe(1);
            expect(lastValues[e]).toBe(expectedSum(e % nSignals));
          }

          expect(() => {
            for (const op of ops) {
              if (op.kind === 'write') {
                const idx = op.sigRaw % nSignals;
                sigs[idx]?.set(op.value);
                current[idx] = op.value;
              } else {
                const eIdx = op.effRaw % nEffects;
                if (!disposed[eIdx]) {
                  disposers[eIdx]?.();
                  disposed[eIdx] = true;
                  runCountAtDispose[eIdx] = runCounts[eIdx];
                }
              }
              for (let e = 0; e < nEffects; e++) {
                if (disposed[e]) {
                  // Frozen: a disposed effect's run count never moves again, no matter what
                  // happens afterward to signals it depended on.
                  expect(runCounts[e]).toBe(runCountAtDispose[e]);
                } else {
                  expect(lastValues[e]).toBe(expectedSum(e % nSignals));
                }
              }
            }
          }).not.toThrow();
        }
      ),
      { numRuns: 50 }
    );
  });
});
