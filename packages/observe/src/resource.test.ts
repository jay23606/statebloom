import { describe, expect, it, vi } from 'vitest';
import { queryError } from '@statebloom/core';
import { createTraceAggregator } from './histogram.js';
import { redact } from './redact.js';
import { resourceUsage } from './resource.js';
import { recordGauge, traced, type TraceEvent } from './trace.js';

const RESOURCES = { worker: ['store', 'projection', 'sync'], 'intent-queue': ['intent'] };

describe('resourceUsage', () => {
  it('exports worker and intent-queue utilization and saturation through the trace sink (injected clock)', async () => {
    let now = 0;
    const exported: TraceEvent[] = [];
    const aggregator = createTraceAggregator({
      batchSize: 100,
      export: (b) => exported.push(...b),
    });
    const options = { enabled: true, clock: () => now, now: () => now };
    const work = (ms: number) => async (): Promise<void> => {
      now += ms;
    };

    // Store worker: two ops, [10,40] (queued from 0) and [50,70].
    now = 10;
    await traced('store', 'emit', {}, aggregator.sink, work(30), { ...options, enqueuedAt: 0 });
    now = 50;
    await traced('projection', 'query', {}, aggregator.sink, work(20), options);

    // Intent queue: three intents enqueued together at 0, drained one at a time from 70.
    now = 70;
    await traced('intent', 'send', {}, aggregator.sink, work(10), { ...options, enqueuedAt: 0 });
    await traced('intent', 'send', {}, aggregator.sink, work(10), { ...options, enqueuedAt: 0 });
    await traced(
      'intent',
      'send',
      {},
      aggregator.sink,
      async () => {
        now += 10;
        throw queryError('rejected', 'send');
      },
      { ...options, enqueuedAt: 0 }
    ).catch(() => {});
    aggregator.flush();

    const usage = resourceUsage(exported, { from: 0, to: 100, resources: RESOURCES });
    expect(usage).toEqual([
      {
        resource: 'worker',
        windowMs: 100,
        ops: 2,
        busyMs: 50,
        utilization: 0.5,
        waitMs: 10,
        maxQueueDepth: 1,
        meanQueueDepth: 0.1,
        errors: 0,
        errorsByKind: {},
      },
      {
        resource: 'intent-queue',
        windowMs: 100,
        ops: 3,
        busyMs: 30,
        utilization: 0.3,
        waitMs: 70 + 80 + 90,
        maxQueueDepth: 3,
        meanQueueDepth: 2.4,
        errors: 1,
        errorsByKind: { query: 1 },
      },
    ]);
    // The same sink holds the queue-time distribution per boundary + op.
    expect(aggregator.percentile('intent', 'send', 100, 'queue')).toBe(90);
  });

  it('counts overlapping runs once and clips to the window', () => {
    const at = (t: number, durationMs: number, queuedMs?: number): TraceEvent => ({
      boundary: 'network',
      op: 'fetch',
      params: redact({}),
      t,
      durationMs,
      ok: true,
      traceId: 'T',
      spanId: `${t}`,
      ...(queuedMs === undefined ? {} : { queuedMs }),
    });
    const [usage] = resourceUsage([at(0, 50), at(25, 50), at(90, 30, 20)], { from: 10, to: 100 });
    expect(usage).toMatchObject({
      resource: 'network',
      busyMs: 65 + 10,
      windowMs: 90,
      waitMs: 20,
      maxQueueDepth: 1,
    });
  });

  it('defaults the window to the events and returns nothing for no events', () => {
    expect(resourceUsage([])).toEqual([]);
    const [usage] = resourceUsage([
      {
        boundary: 'store',
        op: 'gc',
        params: redact({}),
        t: 10,
        durationMs: 10,
        queuedMs: 10,
        ok: true,
        traceId: 'T',
        spanId: 'S',
      },
    ]);
    expect(usage).toMatchObject({ windowMs: 20, busyMs: 10, utilization: 0.5, waitMs: 10 });
  });

  it('reads the queue length from gauge samples exported through the sink, which are not ops (injected clock)', () => {
    let now = 0;
    const exported: TraceEvent[] = [];
    const aggregator = createTraceAggregator({
      batchSize: 100,
      export: (b) => exported.push(...b),
    });
    const options = { enabled: true, now: () => now };
    const sample = (t: number, value: number): void => {
      now = t;
      recordGauge('intent', 'queued', value, aggregator.sink, options);
    };

    // Before the window the queue held 2; inside it, it rose to 5 and fell to 1; after it, 9.
    sample(0, 2);
    sample(20, 5);
    sample(30, 1);
    sample(200, 9);
    aggregator.flush();

    expect(exported[0]).toMatchObject({
      boundary: 'intent',
      op: 'queued',
      durationMs: 0,
      gauge: 2,
    });
    expect(resourceUsage(exported, { from: 10, to: 100 })).toEqual([
      {
        resource: 'intent',
        windowMs: 90,
        ops: 0,
        busyMs: 0,
        utilization: 0,
        waitMs: 0,
        maxQueueDepth: 0,
        meanQueueDepth: 0,
        errors: 0,
        errorsByKind: {},
        queueLength: 1,
        maxQueueLength: 5,
      },
    ]);
    // A window the samples open before: the queue length is the value it opened with.
    expect(resourceUsage(exported, { from: 50, to: 100 })[0]).toMatchObject({
      queueLength: 1,
      maxQueueLength: 1,
    });
  });

  it('sums the gauges one resource holds and leaves the queue length off a resource with none', () => {
    const gauge = (boundary: string, t: number, value: number): TraceEvent => ({
      boundary,
      op: 'queued',
      params: redact({}),
      t,
      durationMs: 0,
      ok: true,
      gauge: value,
      traceId: 'T',
      spanId: `${boundary}${t}`,
    });
    const span: TraceEvent = {
      boundary: 'projection',
      op: 'frame',
      params: redact({}),
      t: 0,
      durationMs: 10,
      ok: true,
      traceId: 'T',
      spanId: 'S',
    };
    const events = [gauge('worker', 0, 2), gauge('intent', 5, 3), gauge('worker', 8, 1), span];
    const usage = resourceUsage(events, {
      from: 0,
      to: 10,
      resources: { queues: ['worker', 'intent'] },
    });
    expect(usage.map((u) => [u.resource, u.queueLength, u.maxQueueLength])).toEqual([
      ['queues', 4, 5],
      ['projection', undefined, undefined],
    ]);
  });

  it('records no gauge sample in production unless sampled', () => {
    const sink: TraceEvent[] = [];
    vi.stubEnv('NODE_ENV', 'production');
    try {
      recordGauge('worker', 'queued', 1, (e) => sink.push(e));
      recordGauge('worker', 'queued', 1, (e) => sink.push(e), { sampleRate: 1 });
    } finally {
      vi.unstubAllEnvs();
    }
    expect(sink.map((e) => e.ok && e.gauge)).toEqual([1]);
  });

  it('maps a boundary:op entry before a bare boundary', () => {
    const at = (op: string): TraceEvent => ({
      boundary: 'projection',
      op,
      params: redact({}),
      t: 0,
      durationMs: 10,
      ok: true,
      traceId: 'T',
      spanId: op,
    });
    const usage = resourceUsage([at('frame'), at('query')], {
      resources: { render: ['projection:frame'], worker: ['projection'] },
    });
    expect(usage.map((u) => [u.resource, u.ops])).toEqual([
      ['render', 1],
      ['worker', 1],
    ]);
  });
});
