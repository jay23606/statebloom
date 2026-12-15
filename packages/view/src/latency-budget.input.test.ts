// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { observeInputLatency, type BudgetReport } from './latency-budget.js';

// A bare EventTarget: the observer needs only add/removeEventListener and `type`/`timeStamp`.
function setup(options?: { budgetMs?: number; onReport?: (r: BudgetReport) => void }) {
  let clock = 1000;
  const target = new EventTarget();
  const paints: Array<() => void> = [];
  const observer = observeInputLatency({
    ...options,
    target,
    now: () => clock,
    nextPaint: (done) => paints.push(done),
  });
  const press = (type: string, timeStamp: number): void => {
    const event = new Event(type);
    Object.defineProperty(event, 'timeStamp', { value: timeStamp });
    target.dispatchEvent(event);
  };
  const paint = (): void => {
    for (const done of paints.splice(0)) done();
  };
  return { observer, press, paint, at: (t: number) => (clock = t) };
}

describe('observeInputLatency', () => {
  it('measures the event timestamp to the next paint', () => {
    const { observer, press, paint, at } = setup();
    at(1040);
    press('keydown', 1000); // the event waited 40ms behind other work before its handler ran
    at(1070);
    paint();

    expect(observer.stats()).toMatchObject({
      count: 1,
      maxMs: 70,
      avgMs: 70,
      last: { latencyMs: 70, type: 'keydown' },
    });
  });

  it('gives each event of one frame its own start time', () => {
    const { observer, press, paint, at } = setup();
    at(1010);
    press('keydown', 1010);
    at(1020);
    press('pointerdown', 1020);
    at(1050);
    paint();

    expect(observer.stats()).toMatchObject({ count: 2, maxMs: 40, avgMs: 35 });
    expect(observer.stats().last).toEqual({ latencyMs: 30, type: 'pointerdown' });
  });

  it('falls back to listener time for a timestamp off the clock', () => {
    const { observer, press, paint, at } = setup();
    at(1005);
    press('keydown', 1_700_000_000_000); // epoch-based, in the clock's future
    at(1015);
    paint();

    expect(observer.stats().last?.latencyMs).toBe(10);
  });

  it('reports each sample against a budget and counts overruns', () => {
    const reports: BudgetReport[] = [];
    const { observer, press, paint, at } = setup({
      budgetMs: 50,
      onReport: (r) => reports.push(r),
    });
    at(1000);
    press('keydown', 1000);
    at(1030);
    paint();
    press('keydown', 1030);
    at(1130);
    paint();

    expect(reports.map((r) => [r.name, r.durationMs, r.withinBudget])).toEqual([
      ['input-to-paint:keydown', 30, true],
      ['input-to-paint:keydown', 100, false],
    ]);
    expect(observer.stats().overBudget).toBe(1);
  });

  it('stops listening and drops pending samples on stop, and resets on reset', () => {
    const { observer, press, paint, at } = setup();
    at(1010);
    press('keydown', 1000);
    paint();
    expect(observer.stats().count).toBe(1);
    observer.reset();
    expect(observer.stats()).toMatchObject({ count: 0, last: undefined, maxMs: 0 });

    press('keydown', 1010);
    observer.stop();
    at(1100);
    paint();
    press('keydown', 1100);
    paint();
    expect(observer.stats().count).toBe(0);
  });

  it('notifies subscribers after a sample, not at the event', () => {
    const { observer, press, paint, at } = setup();
    const seen: number[] = [];
    observer.subscribe((s) => seen.push(s.count));
    at(1010);
    press('keydown', 1000);
    expect(seen).toEqual([]);
    paint();
    expect(seen).toEqual([1]);
  });
});
