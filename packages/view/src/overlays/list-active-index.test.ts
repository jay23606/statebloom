import { describe, expect, it } from 'vitest';
import { clampedStep } from './list-active-index.js';

describe('clampedStep', () => {
  it('steps forward within the middle of the range', () => {
    expect(clampedStep(2, 1, 5)).toBe(3);
  });

  it('steps backward within the middle of the range', () => {
    expect(clampedStep(2, -1, 5)).toBe(1);
  });

  it('clamps at the high end instead of overshooting', () => {
    expect(clampedStep(4, 1, 5)).toBe(4);
  });

  it('clamps at the low end instead of going negative', () => {
    expect(clampedStep(0, -1, 5)).toBe(0);
  });

  it('stays at 0 for a single-item list regardless of direction', () => {
    expect(clampedStep(0, 1, 1)).toBe(0);
    expect(clampedStep(0, -1, 1)).toBe(0);
  });
});
