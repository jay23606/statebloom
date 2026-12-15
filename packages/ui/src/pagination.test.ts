// Exhaustive unit coverage for `paginationRange`, the pure page-list algorithm behind the generic
// Pagination primitive. The algorithm is a pure function so it can be reasoned about and tested
// without lit/jsdom; this file stays DOM-free for the same reason.
import { describe, expect, it } from 'vitest';
import { paginationRange } from './pagination.js';

describe('paginationRange — defensive edges', () => {
  it('pageCount <= 0 returns an empty list', () => {
    expect(paginationRange({ page: 1, pageCount: 0 })).toEqual([]);
    expect(paginationRange({ page: 1, pageCount: -5 })).toEqual([]);
  });

  it('pageCount === 1 returns just [1], regardless of page', () => {
    expect(paginationRange({ page: 1, pageCount: 1 })).toEqual([1]);
    expect(paginationRange({ page: 99, pageCount: 1 })).toEqual([1]);
  });

  it('clamps an out-of-range page (below 1) as if it were page 1', () => {
    expect(paginationRange({ page: 0, pageCount: 10, siblingCount: 1 })).toEqual([
      1,
      2,
      3,
      'ellipsis',
      10,
    ]);
    expect(paginationRange({ page: -20, pageCount: 10, siblingCount: 1 })).toEqual([
      1,
      2,
      3,
      'ellipsis',
      10,
    ]);
  });

  it('clamps an out-of-range page (above pageCount) as if it were the last page', () => {
    expect(paginationRange({ page: 999, pageCount: 10, siblingCount: 1 })).toEqual([
      1,
      'ellipsis',
      8,
      9,
      10,
    ]);
  });

  it('clamps a negative siblingCount to 0', () => {
    // siblingCount 0 → no window padding beyond the current page itself.
    expect(paginationRange({ page: 5, pageCount: 10, siblingCount: -3 })).toEqual([
      1,
      'ellipsis',
      5,
      'ellipsis',
      10,
    ]);
  });
});

describe('paginationRange — small pageCount fits flat, no ellipsis', () => {
  it('pageCount 5, siblingCount 1 (threshold = 5 + 2*1 = 7) shows every page', () => {
    expect(paginationRange({ page: 1, pageCount: 5, siblingCount: 1 })).toEqual([1, 2, 3, 4, 5]);
    expect(paginationRange({ page: 3, pageCount: 5, siblingCount: 1 })).toEqual([1, 2, 3, 4, 5]);
    expect(paginationRange({ page: 5, pageCount: 5, siblingCount: 1 })).toEqual([1, 2, 3, 4, 5]);
  });

  it('exactly at the threshold (pageCount 7, siblingCount 1) still shows every page', () => {
    expect(paginationRange({ page: 4, pageCount: 7, siblingCount: 1 })).toEqual([
      1, 2, 3, 4, 5, 6, 7,
    ]);
  });

  it('one past the threshold (pageCount 8, siblingCount 1) introduces an ellipsis', () => {
    const result = paginationRange({ page: 4, pageCount: 8, siblingCount: 1 });
    expect(result).toContain('ellipsis');
  });
});

describe('paginationRange — siblingCount 1, the default', () => {
  it('current page near the start (page 1, pageCount 10)', () => {
    expect(paginationRange({ page: 1, pageCount: 10, siblingCount: 1 })).toEqual([
      1,
      2,
      3,
      'ellipsis',
      10,
    ]);
  });

  it('current page in the middle (page 5, pageCount 10)', () => {
    expect(paginationRange({ page: 5, pageCount: 10, siblingCount: 1 })).toEqual([
      1,
      'ellipsis',
      4,
      5,
      6,
      'ellipsis',
      10,
    ]);
  });

  it('current page near the end (page 10, pageCount 10)', () => {
    expect(paginationRange({ page: 10, pageCount: 10, siblingCount: 1 })).toEqual([
      1,
      'ellipsis',
      8,
      9,
      10,
    ]);
  });

  it('defaults siblingCount to 1 when omitted', () => {
    expect(paginationRange({ page: 5, pageCount: 10 })).toEqual(
      paginationRange({ page: 5, pageCount: 10, siblingCount: 1 })
    );
  });
});

describe('paginationRange — a gap of exactly one page shows the number, never an ellipsis', () => {
  it('page 4 of 10 (siblingCount 1): first(1)..window(3-5) leaves a single missing page (2)', () => {
    // Window = [3, 5]. The gap between first-page 1 and window-start 3 hides exactly one page (2),
    // so it must be rendered directly, not collapsed into an ellipsis.
    const result = paginationRange({ page: 4, pageCount: 10, siblingCount: 1 });
    expect(result).toEqual([1, 2, 3, 4, 5, 'ellipsis', 10]);
    expect(result).not.toContain(undefined);
  });

  it('symmetric case: page 7 of 10 (siblingCount 1) hides exactly one page (9) before the last', () => {
    // Window = [6, 8]. The gap between window-end 8 and last-page 10 hides exactly one page (9).
    const result = paginationRange({ page: 7, pageCount: 10, siblingCount: 1 });
    expect(result).toEqual([1, 'ellipsis', 6, 7, 8, 9, 10]);
  });
});

describe('paginationRange — siblingCount 2 variants', () => {
  it('current page near the start (page 1, pageCount 20)', () => {
    expect(paginationRange({ page: 1, pageCount: 20, siblingCount: 2 })).toEqual([
      1,
      2,
      3,
      4,
      5,
      'ellipsis',
      20,
    ]);
  });

  it('current page in the middle (page 5, pageCount 20)', () => {
    expect(paginationRange({ page: 5, pageCount: 20, siblingCount: 2 })).toEqual([
      1,
      2,
      3,
      4,
      5,
      6,
      7,
      'ellipsis',
      20,
    ]);
  });

  it('current page near the end (page 20, pageCount 20)', () => {
    expect(paginationRange({ page: 20, pageCount: 20, siblingCount: 2 })).toEqual([
      1,
      'ellipsis',
      16,
      17,
      18,
      19,
      20,
    ]);
  });
});

describe('paginationRange — structural invariants (property-style)', () => {
  const scenarios: Array<{ page: number; pageCount: number; siblingCount: number }> = [
    { page: 1, pageCount: 50, siblingCount: 1 },
    { page: 2, pageCount: 50, siblingCount: 1 },
    { page: 3, pageCount: 50, siblingCount: 1 },
    { page: 25, pageCount: 50, siblingCount: 1 },
    { page: 48, pageCount: 50, siblingCount: 1 },
    { page: 49, pageCount: 50, siblingCount: 1 },
    { page: 50, pageCount: 50, siblingCount: 1 },
    { page: 10, pageCount: 30, siblingCount: 3 },
  ];

  it('always includes the first and last page (when pageCount > 0)', () => {
    for (const scenario of scenarios) {
      const result = paginationRange(scenario);
      expect(result[0]).toBe(1);
      expect(result.at(-1)).toBe(scenario.pageCount);
    }
  });

  it('never places an ellipsis where the surrounding numbers differ by 2 or less', () => {
    for (const scenario of scenarios) {
      const result = paginationRange(scenario);
      for (let i = 0; i < result.length; i += 1) {
        if (result[i] !== 'ellipsis') {
          continue;
        }
        const before = result[i - 1];
        const after = result[i + 1];
        expect(typeof before).toBe('number');
        expect(typeof after).toBe('number');
        // A gap this small must have been filled with the real page number(s) instead.
        expect((after as number) - (before as number)).toBeGreaterThan(2);
      }
    }
  });

  it('numeric entries are strictly increasing with no duplicates', () => {
    for (const scenario of scenarios) {
      const numbers = paginationRange(scenario).filter(
        (item): item is number => item !== 'ellipsis'
      );
      for (let i = 1; i < numbers.length; i += 1) {
        const prevNumber = numbers[i - 1];
        const currentNumber = numbers[i];
        expect(prevNumber).toBeDefined();
        expect(currentNumber).toBeDefined();
        expect(currentNumber as number).toBeGreaterThan(prevNumber as number);
      }
    }
  });
});
