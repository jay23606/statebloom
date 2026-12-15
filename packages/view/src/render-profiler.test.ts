import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MountHost, type ReactiveController } from './reactive-controller.js';
import {
  RenderProfilerController,
  getRenderStats,
  installMountHostProfiler,
  recordRender,
  resetRenderStats,
  subscribeRenderStats,
} from './render-profiler.js';

// A deterministic clock: successive `now()` calls read the next entry, so a test can spell out the
// exact (hostUpdate → hostUpdated) time pairs a flush observes without touching real wall-clock time.
function fakeClock(times: readonly number[]): () => number {
  let i = 0;
  return () => times[i++]!;
}

describe('render-metrics registry', () => {
  beforeEach(() => resetRenderStats());
  afterEach(() => {
    resetRenderStats();
    installMountHostProfiler(false);
  });

  it('aggregates count + last/avg/max per host name', () => {
    recordRender('projectBoard', 4);
    recordRender('projectBoard', 8);
    recordRender('taskDetail', 2);

    const stats = getRenderStats();
    const board = stats.find((s) => s.name === 'projectBoard');
    const detail = stats.find((s) => s.name === 'taskDetail');

    expect(board).toEqual({ name: 'projectBoard', count: 2, lastMs: 8, avgMs: 6, maxMs: 8 });
    expect(detail).toEqual({ name: 'taskDetail', count: 1, lastMs: 2, avgMs: 2, maxMs: 2 });
  });

  it('notifies subscribers on each record and stops after unsubscribe', () => {
    const seen: number[] = [];
    const unsub = subscribeRenderStats((stats) => {
      seen.push(stats.reduce((n, s) => n + s.count, 0));
    });
    recordRender('a', 1);
    recordRender('a', 1);
    unsub();
    recordRender('a', 1);

    expect(seen).toEqual([1, 2]);
  });

  it('resetRenderStats clears the registry', () => {
    recordRender('a', 1);
    resetRenderStats();
    expect(getRenderStats()).toEqual([]);
  });
});

describe('RenderProfilerController', () => {
  beforeEach(() => resetRenderStats());
  afterEach(() => {
    resetRenderStats();
    installMountHostProfiler(false);
  });

  it('measures per-flush duration in hostUpdate/hostUpdated, keyed by the host name', () => {
    // Two flushes: connect() runs the first (now 0 → 5 = 5ms), requestUpdate the second (5 → 12 = 7ms).
    const now = fakeClock([0, 5, 5, 12]);
    const host = new MountHost(() => {}, undefined, { name: 'projectBoard' });
    host.addController(new RenderProfilerController(host, { now }));

    host.connect();
    host.requestUpdate();

    const board = getRenderStats().find((s) => s.name === 'projectBoard');
    expect(board).toEqual({ name: 'projectBoard', count: 2, lastMs: 7, avgMs: 6, maxMs: 7 });
  });

  it('falls back to a stable synthetic label for an unnamed host', () => {
    const now = fakeClock([0, 3]);
    const host = new MountHost(() => {});
    host.addController(new RenderProfilerController(host, { now }));

    host.connect();

    const stats = getRenderStats();
    expect(stats).toHaveLength(1);
    expect(stats[0]!.name).toMatch(/^unnamed-host-\d+$/);
    expect(stats[0]!.count).toBe(1);
  });
});

describe('installMountHostProfiler seam', () => {
  beforeEach(() => resetRenderStats());
  afterEach(() => {
    resetRenderStats();
    installMountHostProfiler(false);
  });

  it('auto-attaches a profiler to hosts constructed while installed', () => {
    let n = 0;
    installMountHostProfiler(
      () => new RenderProfilerController({ name: 'wired' }, { now: () => n++ })
    );

    const host = new MountHost(() => {}, undefined, { name: 'wired' });
    host.connect();

    expect(getRenderStats().find((s) => s.name === 'wired')?.count).toBe(1);
  });

  it('stops auto-attaching once uninstalled — MountHost is byte-for-byte unaffected', () => {
    installMountHostProfiler(false);

    // No profiler installed: a plain host with a normal controller gets no synthetic controller
    // and records no render metrics.
    const log: string[] = [];
    const recorder: ReactiveController = {
      hostConnected: () => log.push('connected'),
      hostUpdate: () => log.push('update'),
      hostUpdated: () => log.push('updated'),
    };
    const host = new MountHost(() => log.push('render'), undefined, { name: 'unwired' });
    host.addController(recorder);
    host.connect();

    expect(log).toEqual(['connected', 'update', 'render', 'updated']);
    expect(getRenderStats()).toEqual([]);
  });
});
