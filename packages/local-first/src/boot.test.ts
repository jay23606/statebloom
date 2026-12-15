import { describe, expect, it } from 'vitest';
import { BOOT_BUDGET_MS, createBootTimer, withinBudget } from './boot.js';

describe('boot timing', () => {
  it('records phase durations against an injected clock', () => {
    let t = 0;
    const timer = createBootTimer(() => t);
    t = 5;
    timer.mark('engine-ready');
    t = 12;
    timer.mark('schema-loaded');
    t = 20;
    timer.mark('first-query');
    const timing = timer.finish();
    expect(timing.phases['engine-ready']).toBe(5);
    expect(timing.phases['first-query']).toBe(20);
    expect(timing.totalMs).toBe(20);
  });

  it('classifies totals against cold/warm budgets', () => {
    expect(withinBudget(300, true)).toBe(true); // warm, under 400
    expect(withinBudget(500, true)).toBe(false); // warm, over 400
    expect(withinBudget(1400, false)).toBe(true); // cold, under 1500
    expect(withinBudget(1600, false)).toBe(false); // cold, over 1500
    expect(BOOT_BUDGET_MS.cold).toBe(1500); // client tables are created lazily, off the cold path
  });
});
