// @vitest-environment happy-dom
// What the Composition and Controllers pages say their samples (./composition.ts) do.
import { afterEach, describe, expect, it, vi } from 'vitest';
import './composition.js';

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('the Composition and context page sample', () => {
  it('gives the nearest provider value to a descendant and updates it on change', () => {
    document.body.innerHTML =
      '<docs-density-root><docs-density-label></docs-density-label></docs-density-root>';
    const root = document.querySelector('docs-density-root')!;
    expect(root.querySelector('p')?.textContent).toBe('Density: comfortable');
    root.querySelector('button')!.click();
    expect(root.querySelector('p')?.textContent).toBe('Density: compact');
  });

  it('renders the fallback for a consumer with no provider above it', () => {
    const label = document.createElement('docs-density-label');
    document.body.append(label);
    expect(label.querySelector('p')?.textContent).toBe('Density: not provided');
  });
});

describe('the Lifecycle and controllers page samples', () => {
  it('starts the controller on connect and stops it on disconnect, each time', async () => {
    vi.useFakeTimers({ now: new Date('2026-01-01T00:00:00Z') });
    const clock = document.createElement('docs-clock');
    document.body.append(clock);
    expect(clock.querySelector('time')?.textContent).toBe('2026-01-01T00:00:00.000Z');
    vi.advanceTimersByTime(2000);
    expect(clock.querySelector('time')?.textContent).toBe('2026-01-01T00:00:02.000Z');

    clock.remove();
    await Promise.resolve();
    expect(vi.getTimerCount()).toBe(0);

    document.body.append(clock);
    expect(vi.getTimerCount()).toBe(1);
  });

  it('disposes what addDisposer holds once the element is removed', async () => {
    vi.useFakeTimers();
    const watch = document.createElement('docs-stopwatch');
    document.body.append(watch);
    vi.advanceTimersByTime(3000);
    expect(watch.querySelector('p')?.textContent).toBe('3 s');

    watch.remove();
    await vi.advanceTimersByTimeAsync(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});
