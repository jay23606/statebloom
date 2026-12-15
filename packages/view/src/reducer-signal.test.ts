// Coverage for `reducerSignal`, the typed-action state-machine primitive. Every test here maps to
// one of the design decisions in packages/view/DESIGN.md, `reducer-signal.ts`; that is the "why", this
// file is the "proof".
//
// The first test is the load-bearing one and the easiest to fake, so it is written as an explicit
// A/B: the plain-`signal` read-modify-write control and the `reducerSignal` version sit in the same
// test body, so the contrast is visible at the point of assertion rather than asserted on faith.
import { describe, expect, it } from 'vitest';
import { ReactiveCycleError, batch, effect, getNodeName, signal } from './signals.js';
import { reducerSignal } from './reducer-signal.js';

describe('reducerSignal — the ordering guarantee (AC2)', () => {
  it('two updates issued back-to-back both land, where the equivalent read-modify-write `set` pair provably loses one', () => {
    // ── negative control: a plain signal driven by read-modify-write `set` ──────────────────
    const count = signal(0);
    const tick = signal(0);
    // A collaborator that applies its own +1 when woken. It watches `tick`, not `count`: an effect
    // that both reads and writes the same signal is a cycle and `signal.set` throws
    // `ReactiveCycleError` for it, so a read-modify-write collaborator is always written against a
    // separate wake-up channel exactly like this. Nothing here is sabotaged — this is the shape a
    // reasonable author writes.
    effect(() => {
      if (tick() === 0) return;
      count.set(count.peek() + 1);
    });

    const captured = count.peek(); // read...
    tick.set(1); // ...work in between wakes the collaborator: count 0 -> 1...
    count.set(captured + 1); // ...write a value derived from the stale capture: 0 + 1 = 1

    // Two +1s were issued; only one survives. The capture went stale the moment the collaborator
    // committed, and `set` has no way to notice.
    expect(count.peek()).toBe(1);

    // ── reducerSignal: the same two updates, expressed as actions ─────────────────────────────
    const [state, dispatch] = reducerSignal(0, (m: number, _a: 'inc') => m + 1);
    const tick2 = signal(0);
    effect(() => {
      if (tick2() === 0) return;
      dispatch('inc');
    });

    // There is no `captured` here, and that absence is what prevents the lost update. An action
    // names the intent ("inc"), not a value derived from a read that can go stale; the fold always
    // runs against the model as committed at the moment it is applied.
    tick2.set(1);
    dispatch('inc');

    expect(state.peek()).toBe(2);
  });

  it('a dispatch from an effect woken by an in-flight drain is enqueued and folded against the model as of THAT step, not the drain start', () => {
    const seen: number[] = [];
    const [state, dispatch] = reducerSignal(0, (m: number, a: 'a' | 'b') =>
      a === 'a' ? m + 1 : m * 10
    );
    const dispose = effect(() => {
      const v = state();
      seen.push(v);
      // Woken by the drain's own commit — a drain IS in flight here, so this enqueues rather than
      // throwing (contrast with the read-and-dispatch cycle test below, where none is).
      if (v === 1) dispatch('b');
    });
    expect(seen).toEqual([0]);

    dispatch('a');

    // `b` is `m * 10`, chosen so the two candidate fold inputs are distinguishable: folded against
    // the model as of its own step (1) it yields 10; folded against the model as of the drain's
    // start (0) it would have yielded 0. The observed sequence — not just the final value — pins
    // both the per-action commit granularity (header's "Commit granularity") and the fold input.
    expect(seen).toEqual([0, 1, 10]);
    expect(state.peek()).toBe(10);
    dispose();
  });
});

describe('reducerSignal — reentrancy', () => {
  it('dispatching from inside apply() throws ReactiveCycleError naming the reducer, and leaves it usable', () => {
    let reenter = true;
    // Referencing `dispatch` inside the initializer is safe: `apply` is deferred, so the binding is
    // assigned long before it runs (same pattern as signals.property.test.ts's self-referencing
    // `computed`).
    const [state, dispatch] = reducerSignal(
      0,
      (m: number, _a: 'inc') => {
        if (reenter) dispatch('inc');
        return m + 1;
      },
      { name: 'counter' }
    );

    expect(() => dispatch('inc')).toThrow(ReactiveCycleError);
    expect(() => dispatch('inc')).toThrow(
      'reducer "counter" dispatched an action from inside its own apply()'
    );
    // Nothing committed: `apply` never returned a model.
    expect(state.peek()).toBe(0);

    // Not wedged — the drain flags were reset in a `finally` and the queue cleared.
    reenter = false;
    dispatch('inc');
    expect(state.peek()).toBe(1);
  });

  it('an effect that READS the state and dispatches with no drain in flight still hits signal.set’s existing cycle guard', () => {
    const [state, dispatch] = reducerSignal(0, (m: number, _a: 'inc') => m + 1);
    // Deliberately not special-cased: suppressing this would make `reducerSignal` a way to hide a
    // genuine self-write cycle. The error must be the underlying one from `signal.set`, not ours.
    expect(() =>
      effect(() => {
        state();
        dispatch('inc');
      })
    ).toThrow(ReactiveCycleError);
    expect(() =>
      effect(() => {
        state();
        dispatch('inc');
      })
    ).toThrow('wrote to a signal it reads, during its own run');
  });
});

describe('reducerSignal — batch', () => {
  it('coalesces notification to one effect run while the model still updates synchronously per action', () => {
    const [state, dispatch] = reducerSignal(0, (m: number, a: number) => m + a);
    const seen: number[] = [];
    const dispose = effect(() => void seen.push(state()));
    expect(seen).toEqual([0]);

    batch(() => {
      dispatch(1);
      // Half one: the fold is synchronous, batch or no batch.
      expect(state.peek()).toBe(1);
      dispatch(2);
      expect(state.peek()).toBe(3);
      // Half two: notification is deferred to the outermost batch exit, exactly like a `set`.
      expect(seen).toEqual([0]);
    });

    expect(seen).toEqual([0, 3]);
    expect(state.peek()).toBe(3);
    dispose();
  });
});

describe('reducerSignal — untrack', () => {
  it('reading an upstream signal inside apply() does not subscribe the dispatching reaction to it, and always sees the fresh value', () => {
    const rate = signal(2);
    const [total, dispatch] = reducerSignal(0, (m: number, a: number) => m + a * rate());
    const trigger = signal(0);
    let runs = 0;
    const dispose = effect(() => {
      trigger();
      runs++;
      dispatch(1);
    });

    expect(runs).toBe(1);
    expect(total.peek()).toBe(2);

    // Without the `untrack()` wrapper around `apply`, the `rate()` read above would have been
    // attributed to the running effect, and this write would re-run it.
    rate.set(5);
    expect(runs).toBe(1);
    expect(total.peek()).toBe(2);

    // ...and the read is genuinely live, not a stale closure capture: the next fold uses 5.
    trigger.set(1);
    expect(runs).toBe(2);
    expect(total.peek()).toBe(7);
    dispose();
  });
});

describe('reducerSignal — equals is honored per folded step', () => {
  it('a fold returning an Object.is-equal model does not notify', () => {
    const [state, dispatch] = reducerSignal(0, (m: number, a: number) => m + a);
    let runs = 0;
    const dispose = effect(() => {
      state();
      runs++;
    });
    expect(runs).toBe(1);

    dispatch(0); // 0 + 0 === 0
    expect(runs).toBe(1);
    dispatch(1);
    expect(runs).toBe(2);
    expect(state.peek()).toBe(1);
    dispose();
  });

  it('a custom equals is respected, and an "unchanged" fold is discarded rather than retained', () => {
    interface Row {
      readonly id: number;
      readonly label: string;
    }
    const [row, dispatch] = reducerSignal<Row, string>(
      { id: 1, label: 'a' },
      (m, label) => ({ id: m.id, label }),
      { equals: (x, y) => x.id === y.id }
    );
    let runs = 0;
    const dispose = effect(() => {
      row();
      runs++;
    });
    expect(runs).toBe(1);

    dispatch('b'); // a brand-new object, but equal under the custom `equals`
    expect(runs).toBe(1);
    // `signal.set` short-circuits an unchanged write entirely, so the folded model is dropped, not
    // stored — the retained model is what the next fold sees. Asserted so the semantics are pinned
    // rather than incidental.
    expect(row.peek().label).toBe('a');
    dispose();
  });
});

describe('reducerSignal — a throwing apply', () => {
  it('does not wedge the reducer and does not apply a leftover backlog', () => {
    const applied: number[] = [];
    const [state, dispatch] = reducerSignal(0, (m: number, a: number) => {
      if (a === 13) throw new Error('bad action');
      applied.push(a);
      return m + a;
    });
    // Stages a backlog behind the throwing action, so "the queue is cleared" is observable rather
    // than vacuous: at the moment `13` throws, `99` is still queued.
    const dispose = effect(() => {
      if (state() !== 1) return;
      dispatch(13);
      dispatch(99);
    });

    expect(() => dispatch(1)).toThrow('bad action');
    expect(applied).toEqual([1]); // 99 was discarded, never folded
    expect(state.peek()).toBe(1);

    // Still usable afterwards.
    dispatch(2);
    expect(state.peek()).toBe(3);
    expect(applied).toEqual([1, 2]);
    dispose();
  });
});

describe('reducerSignal — an effect throwing during notification', () => {
  type Action = { text: string; type: 'add' };
  const todos = (): ReturnType<typeof reducerSignal<readonly string[], Action>> =>
    reducerSignal<readonly string[], Action>([], (m, a) => [...m, a.text]);

  it('applies an action accepted during the drain even though an unrelated effect throws, and still reports the error', () => {
    const [list, dispatch] = todos();
    // Follow-up effect: dispatches an audit action when a user add lands.
    effect(() => {
      if (list().at(-1) === 'buy milk') dispatch({ type: 'add', text: 'audit: buy milk' });
    });
    // Unrelated renderer with a bug.
    effect(() => {
      if (list().length > 0) throw new Error('renderer bug');
    });

    expect(() => dispatch({ type: 'add', text: 'buy milk' })).toThrow('renderer bug');
    expect(list.peek()).toEqual(['buy milk', 'audit: buy milk']);
  });

  it('several notification errors surface together as an AggregateError', () => {
    const [list, dispatch] = todos();
    effect(() => {
      if (list().at(-1) === 'a') dispatch({ type: 'add', text: 'b' });
    });
    effect(() => {
      if (list().length > 0) throw new Error(`render ${list().length}`);
    });

    let thrown: unknown;
    try {
      dispatch({ type: 'add', text: 'a' });
    } catch (err) {
      thrown = err;
    }
    expect(thrown).toBeInstanceOf(AggregateError);
    expect((thrown as AggregateError).errors.map((e) => (e as Error).message)).toEqual([
      'render 1',
      'render 2',
    ]);
    expect(list.peek()).toEqual(['a', 'b']);
  });

  it('a throwing apply still discards the backlog and leaves the reducer usable, alongside an earlier notification error', () => {
    const [state, dispatch] = reducerSignal(0, (m: number, a: number) => {
      if (a === 13) throw new Error('bad action');
      return m + a;
    });
    effect(() => {
      if (state() === 1) throw new Error('renderer bug');
    });
    effect(() => {
      if (state() !== 1) return;
      dispatch(13);
      dispatch(99);
    });

    let thrown: unknown;
    try {
      dispatch(1);
    } catch (err) {
      thrown = err;
    }
    expect((thrown as AggregateError).errors.map((e) => (e as Error).message)).toEqual([
      'renderer bug',
      'bad action',
    ]);
    expect(state.peek()).toBe(1); // 99 was discarded, never folded

    dispatch(2);
    expect(state.peek()).toBe(3);
  });

  it('folds in FIFO order when nothing throws', () => {
    const [list, dispatch] = todos();
    effect(() => {
      if (list().at(-1) === 'a') {
        dispatch({ type: 'add', text: 'b' });
        dispatch({ type: 'add', text: 'c' });
      }
    });
    dispatch({ type: 'add', text: 'a' });
    expect(list.peek()).toEqual(['a', 'b', 'c']);
  });
});

describe('reducerSignal — surface', () => {
  it('returns a genuinely .set-less ReadonlySignal', () => {
    const [state] = reducerSignal(0, (m: number, _a: 'inc') => m + 1);
    expect('set' in state).toBe(false);
    expect(state()).toBe(0);
    expect(state.get()).toBe(0);
    expect(state.peek()).toBe(0);
  });

  it('getNodeName(state) is undefined even when options.name is given — the documented readonly()-wrapper limitation', () => {
    const [state] = reducerSignal(0, (m: number, _a: 'inc') => m + 1, { name: 'counter' });
    // `readonly()` returns a wrapper that signals.ts never registers in its `nodeHandles` WeakMap,
    // and that map is module-private. The name still reaches the `ReactiveCycleError` message
    // above; only the devtools introspection seam cannot see it. Pinned as a test so the limitation
    // is a decision, not a surprise.
    expect(getNodeName(state)).toBeUndefined();
  });
});
