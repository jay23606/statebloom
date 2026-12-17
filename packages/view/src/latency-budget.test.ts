// Latency-budget instrumentation. The gate follows the codebase's "fail loud in dev/test, calm in
// production" precedent: a strict-mode overrun throws a descriptive error; a
// lenient-mode overrun reports the fact and degrades calmly.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  LatencyBudgetError,
  assertWithinBudget,
  getBudgetMode,
  measureBudget,
  measureBudgetAsync,
  setBudgetMode,
  type BudgetReport,
  type BudgetSpan,
} from './latency-budget.js';

// A deterministic clock: each call returns the next queued timestamp, so a test can force any
// measured duration without doing real work (which would be flaky on a loaded CI runner).
function fakeClock(...timestamps: number[]): () => number {
  let i = 0;
  return () => timestamps[Math.min(i++, timestamps.length - 1)] ?? 0;
}

afterEach(() => {
  setBudgetMode('strict');
});

describe('measureBudget (sync)', () => {
  it('returns the callback value and does not throw when within budget', () => {
    const now = fakeClock(0, 40); // 40ms elapsed, budget 100ms
    const value = measureBudget('open-task-panel', 100, () => 42, { now, mode: 'strict' });
    expect(value).toBe(42);
  });

  it('throws a descriptive LatencyBudgetError in strict mode when over budget', () => {
    const now = fakeClock(0, 250); // 250ms elapsed, budget 100ms
    let caught: unknown;
    try {
      measureBudget('open-task-panel', 100, () => 42, { now, mode: 'strict' });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(LatencyBudgetError);
    const message = (caught as Error).message;
    expect(message).toContain('open-task-panel'); // names the measurement
    expect(message).toContain('250'); // actual duration
    expect(message).toContain('100'); // budget
    expect((caught as LatencyBudgetError).report.withinBudget).toBe(false);
  });

  it('does NOT throw in lenient mode over budget; still returns the value', () => {
    const now = fakeClock(0, 250);
    const reports: BudgetReport[] = [];
    const value = measureBudget('open-task-panel', 100, () => 'ok', {
      now,
      mode: 'lenient',
      onReport: (r) => reports.push(r),
    });
    expect(value).toBe('ok');
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({
      name: 'open-task-panel',
      budgetMs: 100,
      withinBudget: false,
    });
    expect(reports[0]?.durationMs).toBe(250);
  });

  it('invokes onReport even when within budget (telemetry sees every measurement)', () => {
    const now = fakeClock(0, 10);
    const reports: BudgetReport[] = [];
    measureBudget('keypress', 16, () => undefined, { now, onReport: (r) => reports.push(r) });
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ name: 'keypress', withinBudget: true, durationMs: 10 });
  });
});

describe('measureBudgetAsync', () => {
  it('resolves the callback value when within budget', async () => {
    const now = fakeClock(0, 50);
    const value = await measureBudgetAsync('load-shape', 200, async () => 'rows', {
      now,
      mode: 'strict',
    });
    expect(value).toBe('rows');
  });

  it('rejects with LatencyBudgetError in strict mode when the promise takes too long', async () => {
    const now = fakeClock(0, 500);
    await expect(
      measureBudgetAsync('load-shape', 200, async () => 'rows', { now, mode: 'strict' })
    ).rejects.toBeInstanceOf(LatencyBudgetError);
  });

  it('resolves calmly in lenient mode over budget and reports the overrun', async () => {
    const now = fakeClock(0, 500);
    const reports: BudgetReport[] = [];
    const value = await measureBudgetAsync('load-shape', 200, async () => 'rows', {
      now,
      mode: 'lenient',
      onReport: (r) => reports.push(r),
    });
    expect(value).toBe('rows');
    expect(reports[0]?.withinBudget).toBe(false);
  });
});

describe('assertWithinBudget (gate primitive)', () => {
  it('throws in strict mode and is silent within budget', () => {
    const within: BudgetReport = { name: 'x', budgetMs: 100, durationMs: 10, withinBudget: true };
    const over: BudgetReport = { name: 'x', budgetMs: 100, durationMs: 300, withinBudget: false };
    expect(() => assertWithinBudget(within, { mode: 'strict' })).not.toThrow();
    expect(() => assertWithinBudget(over, { mode: 'strict' })).toThrow(LatencyBudgetError);
  });

  it('does not throw in lenient mode over budget', () => {
    const over: BudgetReport = { name: 'x', budgetMs: 100, durationMs: 300, withinBudget: false };
    expect(() => assertWithinBudget(over, { mode: 'lenient' })).not.toThrow();
  });
});

describe('module mode', () => {
  it('defaults measurements to the module mode when no per-call mode is given', () => {
    setBudgetMode('lenient');
    expect(getBudgetMode()).toBe('lenient');
    const now = fakeClock(0, 999);
    // No per-call mode → falls back to the lenient module mode → no throw.
    expect(() => measureBudget('x', 1, () => 0, { now })).not.toThrow();
  });

  it('a per-call mode overrides the module mode', () => {
    setBudgetMode('lenient');
    const now = fakeClock(0, 999);
    expect(() => measureBudget('x', 1, () => 0, { now, mode: 'strict' })).toThrow(
      LatencyBudgetError
    );
  });
});

// The three application interaction paths that call `measureBudget` use these exact name/budget
// pairs (task-detail panel open, primary-view navigation, grid keypress-to-paint; see the
// application integration points and packages/view/src/virtual-list.ts). Those call sites do not
// inject a fake clock (they measure real interactions), so the deterministic strict-throw /
// lenient-continue contract for each budget is proven here, against the real `measureBudget`. Each
// call site's own test file (mountTaskDetailController.test.ts, mountContentRouter.test.ts,
// virtual-list.latency-budget.test.ts) proves the wiring — that the real call site invokes
// `measureBudget` with this exact name/budget — via a spy on this module.
describe('wired budget contracts', () => {
  const wired: ReadonlyArray<{ budgetMs: number; name: string }> = [
    { name: 'open-task-panel', budgetMs: 100 }, // "Open a task / panel" — performance_budget.md
    { name: 'navigate-primary-view', budgetMs: 150 }, // "Navigate between primary views"
    { name: 'grid-keypress-to-paint', budgetMs: 16 }, // "Keypress / typing feedback"
  ];

  it.each(wired)(
    'strict mode throws LatencyBudgetError when "$name" (budget $budgetMs ms) overruns',
    ({ name, budgetMs }) => {
      const now = fakeClock(0, budgetMs * 4); // comfortably over budget, deterministic
      expect(() => measureBudget(name, budgetMs, () => undefined, { now, mode: 'strict' })).toThrow(
        LatencyBudgetError
      );
    }
  );

  it.each(wired)(
    'lenient mode does NOT throw when "$name" (budget $budgetMs ms) overruns, and reports it',
    ({ name, budgetMs }) => {
      const now = fakeClock(0, budgetMs * 4);
      const reports: BudgetReport[] = [];
      const value = measureBudget(name, budgetMs, () => 'ok', {
        now,
        mode: 'lenient',
        onReport: (r) => reports.push(r),
      });
      expect(value).toBe('ok'); // the result still passes through calmly
      expect(reports).toHaveLength(1);
      expect(reports[0]).toMatchObject({ name, budgetMs, withinBudget: false });
    }
  );
});

describe('real-clock smoke (no injected now)', () => {
  it('measures a trivial synchronous call within a generous budget', () => {
    const spy = vi.fn(() => 7);
    const value = measureBudget('trivial', 10_000, spy, { mode: 'strict' });
    expect(value).toBe(7);
    expect(spy).toHaveBeenCalledOnce();
  });
});

// Under `NODE_ENV === 'test'` the module's ambient default is `lenient`, unless `PERF_STRICT=1` opts
// a dedicated, serially-run perf gate into strict enforcement. Under the parallel
// vitest/turbo `test` run, CPU contention across many concurrently building/testing packages
// can push a real (unmocked) wall-clock measurement in a functional test past its budget; in strict
// mode an application's gate then throws on noise, not on a regression. (The grid's own
// `grid-keypress-to-paint` gate is always lenient: `virtual-list.budget-mode.test.ts`.) These tests
// re-evaluate the module fresh (via
// `vi.resetModules()` + a dynamic re-import) against the real, un-overridden `process.env`, so they
// exercise `detectDefaultMode()` itself rather than the `setBudgetMode` escape hatch covered above.
describe('ambient default mode under NODE_ENV=test', () => {
  // No `@types/node` in this package's tsconfig (types are read via the same untyped `globalThis`
  // cast `detectDefaultMode()` itself uses), so go through the same seam here rather than the
  // ambient `process` global.
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process
    ?.env;
  const originalNodeEnv = env?.NODE_ENV;
  const originalPerfStrict = env?.PERF_STRICT;

  afterEach(() => {
    if (!env) return;
    if (originalNodeEnv === undefined) delete env.NODE_ENV;
    else env.NODE_ENV = originalNodeEnv;
    if (originalPerfStrict === undefined) delete env.PERF_STRICT;
    else env.PERF_STRICT = originalPerfStrict;
  });

  it("defaults to lenient under vitest's ambient NODE_ENV=test with no PERF_STRICT set", async () => {
    expect(env?.NODE_ENV).toBe('test'); // vitest's real ambient value, not simulated
    if (env) delete env.PERF_STRICT;
    vi.resetModules();
    const fresh = await import('./latency-budget.js');
    expect(fresh.getBudgetMode()).toBe('lenient'); //
  });

  it('opts back into strict when PERF_STRICT=1 is set alongside NODE_ENV=test', async () => {
    if (env) {
      env.NODE_ENV = 'test';
      env.PERF_STRICT = '1';
    }
    vi.resetModules();
    const fresh = await import('./latency-budget.js');
    expect(fresh.getBudgetMode()).toBe('strict'); //
  });
});

// A span that records its lifecycle, standing in for `@statebloom/observe`'s `startSpan` result.
function recordingSpan(traceId: string, recording = true) {
  const calls: string[] = [];
  const span: BudgetSpan = {
    context: { traceId, spanId: `${traceId}-root` },
    recording,
    end: () => calls.push('end'),
    fail: (thrown) => calls.push(`fail:${String(thrown)}`),
  };
  return { span, calls };
}

describe('measureBudget trace span', () => {
  it('hands fn the span context and closes the span before onReport sees its trace id', () => {
    const { span, calls } = recordingSpan('T1');
    const names: string[] = [];
    let seen: unknown;
    measureBudget(
      'open-task-panel',
      100,
      (trace) => {
        seen = trace;
      },
      {
        now: fakeClock(0, 250),
        mode: 'lenient',
        span: (name) => {
          names.push(name);
          return span;
        },
        onReport: (r) => calls.push(`report:${r.traceId}`),
      }
    );
    expect(names).toEqual(['open-task-panel']);
    expect(seen).toEqual({ traceId: 'T1', spanId: 'T1-root' });
    expect(calls).toEqual(['end', 'report:T1']);
  });

  it('keeps the trace id on the strict-mode overrun error', () => {
    const { span } = recordingSpan('T2');
    let caught: unknown;
    try {
      measureBudget('keypress', 16, () => 1, {
        now: fakeClock(0, 40),
        mode: 'strict',
        span: () => span,
      });
    } catch (err) {
      caught = err;
    }
    expect((caught as LatencyBudgetError).report.traceId).toBe('T2');
  });

  it('carries the trace id from measureBudgetAsync too', async () => {
    const { span } = recordingSpan('T3');
    const reports: BudgetReport[] = [];
    await measureBudgetAsync('load-shape', 200, async () => 'rows', {
      now: fakeClock(0, 10),
      span: () => span,
      onReport: (r) => reports.push(r),
    });
    expect(reports[0]?.traceId).toBe('T3');
  });

  it('leaves traceId off when no span is configured, tracing is off, or the trace is unsampled', () => {
    const reports: BudgetReport[] = [];
    const options = { now: fakeClock(0, 10), onReport: (r: BudgetReport) => reports.push(r) };
    measureBudget('a', 100, () => 1, options);
    measureBudget('b', 100, () => 1, { ...options, span: () => undefined });
    measureBudget('c', 100, () => 1, { ...options, span: () => recordingSpan('T4', false).span });
    expect(reports.map((r) => 'traceId' in r)).toEqual([false, false, false]);
  });

  it('fails the span and re-throws when fn throws or rejects, with no report', async () => {
    const reports: BudgetReport[] = [];
    const sync = recordingSpan('T5');
    expect(() =>
      measureBudget(
        'x',
        100,
        () => {
          throw new Error('boom');
        },
        { span: () => sync.span, onReport: (r) => reports.push(r) }
      )
    ).toThrow('boom');
    const rejected = recordingSpan('T6');
    await expect(
      measureBudgetAsync('y', 100, () => Promise.reject(new Error('late')), {
        span: () => rejected.span,
        onReport: (r) => reports.push(r),
      })
    ).rejects.toThrow('late');
    expect(sync.calls).toEqual(['fail:Error: boom']);
    expect(rejected.calls).toEqual(['fail:Error: late']);
    expect(reports).toEqual([]);
  });
});
