/** @vitest-environment jsdom */
// Sparkline scaling for negative, 0..1 ratio, non-finite and very large data.
import { afterEach, describe, expect, it } from 'vitest';
import { render } from '@statebloom/view';
import { sparkline } from './sparkline.js';

afterEach(() => document.body.replaceChildren());

const mount = (t: unknown): HTMLElement => {
  const c = document.createElement('div');
  document.body.append(c);
  render(t, c);
  return c;
};
const ys = (c: HTMLElement): number[] =>
  c
    .querySelector('polyline')!
    .getAttribute('points')!
    .split(' ')
    .map((p) => Number(p.split(',')[1]));

describe('sparkline scaling', () => {
  it('negative values stay inside the 0..32 viewBox', () => {
    for (const y of ys(mount(sparkline([-5, -2, -8, 3], 'red')))) {
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(32);
    }
  });

  it('a 0..1 ratio series uses the full height', () => {
    const y = ys(mount(sparkline([0.01, 0.02, 0.03, 0.04], 'red')));
    expect(Math.min(...y)).toBe(0);
    expect(Math.max(...y)).toBe(32);
  });

  it('a NaN in the data does not blank the line', () => {
    const c = mount(sparkline([1, 2, Number.NaN, 4], 'red'));
    const points = c.querySelector('polyline')!.getAttribute('points')!;
    expect(points).not.toContain('NaN');
    expect(points.split(' ')).toHaveLength(3);
  });

  it('handles very large series without overflowing the stack', () => {
    const data = Array.from({ length: 300_000 }, (_unused, i) => i);
    expect(() => mount(sparkline(data, 'red'))).not.toThrow();
  });
});
