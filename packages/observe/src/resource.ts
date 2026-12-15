// USE-method resource view (utilization, saturation, errors per resource) derived from trace
// events. A resource is a set of boundary labels (or `boundary:op` pairs) whose spans run on it.
// Over a window:
//
// - utilization: the union of the resource's run intervals `[t, t + durationMs]`, divided by the
//   window. For a serial resource (the store worker, the main thread) it is the busy ratio; for a
//   concurrent one (the network) it is the fraction of the window with at least one op in flight.
// - saturation: work waiting for the resource, from the wait intervals `[t - queuedMs, t]`: total
//   wait, the largest number of ops waiting at once, and the mean number waiting (total wait divided
//   by the window, Little's law). Only spans recorded with an enqueue time carry a wait.
// - errors: error events of the resource whose start falls in the window, by error kind.
// - queue length: from gauge samples (`recordGauge`), the work waiting at the window's end and the
//   most waiting at once. Unlike the wait figures, it counts work that has not run yet.
//
// Every value is computed from the events alone, so the same view works on a ring buffer, an
// exported batch, or events collected in another realm.

import type { TraceEvent } from './trace.js';

/** USE figures for one resource over one window. */
export interface ResourceUsage {
  /** Run time inside the window, overlapping runs counted once. */
  readonly busyMs: number;
  readonly errors: number;
  /** Error events by `ErrorSummary.kind`. */
  readonly errorsByKind: Readonly<Record<string, number>>;
  /** Most ops waiting at the same moment. */
  readonly maxQueueDepth: number;
  /** Largest {@link queueLength} at any moment of the window. Present only with gauge samples. */
  readonly maxQueueLength?: number;
  /** Mean ops waiting over the window: `waitMs / windowMs`. */
  readonly meanQueueDepth: number;
  /** Spans that ran or waited inside the window; gauge samples are not ops. */
  readonly ops: number;
  /** The latest sample at or before the window's end of each gauge the resource holds, summed.
   * Present only when the resource has a gauge sample at or before the window's end. */
  readonly queueLength?: number;
  readonly resource: string;
  /** `busyMs / windowMs`, 0..1; 0 for an empty window. */
  readonly utilization: number;
  /** Wait time inside the window, summed over ops. */
  readonly waitMs: number;
  readonly windowMs: number;
}

/** Options for {@link resourceUsage}. */
export interface ResourceUsageOptions {
  /** Window start (wall-clock ms). Default: the earliest wait or run start among the events. */
  from?: number;
  /** Resource name → the spans that run on it: a boundary label (`'worker'`) or a boundary and op
   * (`'projection:frame'`); a `boundary:op` entry wins over a bare boundary. A span no entry
   * matches is a resource named after its boundary. Default: every boundary is its own resource. */
  resources?: Readonly<Record<string, ReadonlyArray<string>>>;
  /** Window end (wall-clock ms). Default: the latest run end among the events. */
  to?: number;
}

function unionLength(intervals: Array<readonly [number, number]>): number {
  intervals.sort((a, b) => a[0] - b[0]);
  let total = 0;
  let cursor = -Infinity;
  for (const [from, to] of intervals) {
    const start = Math.max(from, cursor);
    if (to > start) {
      total += to - start;
      cursor = to;
    }
  }
  return total;
}

function maxDepth(intervals: ReadonlyArray<readonly [number, number]>): number {
  // An interval ending exactly when another starts does not overlap it: ends sort first.
  const edges = intervals
    .flatMap(([from, to]): Array<readonly [number, number]> => [
      [from, 1],
      [to, -1],
    ])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let depth = 0;
  let max = 0;
  for (const [, delta] of edges) {
    depth += delta;
    max = Math.max(max, depth);
  }
  return max;
}

// Per resource, its gauges' latest value after each sample in time order: the most is taken over
// the samples inside the window plus the value the window opened with.
function gaugeFigures(
  samples: Array<readonly [number, string, number]>,
  from: number
): { maxQueueLength: number; queueLength: number } | undefined {
  if (samples.length === 0) return undefined;
  samples.sort((a, b) => a[0] - b[0]);
  const values = new Map<string, number>();
  const total = (): number => {
    let sum = 0;
    for (const value of values.values()) sum += value;
    return sum;
  };
  let max = -Infinity;
  for (const [t, gauge, value] of samples) {
    if (t >= from && max === -Infinity && values.size > 0) max = total();
    values.set(gauge, value);
    if (t >= from) max = Math.max(max, total());
  }
  const queueLength = total();
  return { queueLength, maxQueueLength: Math.max(max, queueLength) };
}

interface Acc {
  errorsByKind: Record<string, number>;
  /** Gauge samples at or before the window's end: `[t, boundary:op, value]`. */
  gauges: Array<readonly [number, string, number]>;
  ops: number;
  runs: Array<readonly [number, number]>;
  waits: Array<readonly [number, number]>;
}

/**
 * USE figures per resource over `[from, to]`, one entry per resource with at least one event, in
 * first-seen order. Events are clipped to the window.
 */
export function resourceUsage(
  events: ReadonlyArray<TraceEvent>,
  options: ResourceUsageOptions = {}
): ReadonlyArray<ResourceUsage> {
  const resourceOf = new Map<string, string>();
  for (const [resource, members] of Object.entries(options.resources ?? {})) {
    for (const member of members) resourceOf.set(member, resource);
  }
  let from = options.from ?? Infinity;
  let to = options.to ?? -Infinity;
  if (options.from === undefined || options.to === undefined) {
    for (const e of events) {
      if (options.from === undefined) from = Math.min(from, e.t - (e.queuedMs ?? 0));
      if (options.to === undefined) to = Math.max(to, e.t + e.durationMs);
    }
  }
  const windowMs = Math.max(0, to - from);

  const accs = new Map<string, Acc>();
  const accOf = (e: TraceEvent): Acc => {
    const resource =
      resourceOf.get(`${e.boundary}:${e.op}`) ?? resourceOf.get(e.boundary) ?? e.boundary;
    let acc = accs.get(resource);
    if (acc === undefined) {
      acc = { ops: 0, runs: [], waits: [], errorsByKind: {}, gauges: [] };
      accs.set(resource, acc);
    }
    return acc;
  };
  for (const e of events) {
    if (e.ok && e.gauge !== undefined) {
      // A sample before the window still holds the value the window opens with.
      if (e.t <= to) accOf(e).gauges.push([e.t, `${e.boundary}:${e.op}`, e.gauge]);
      continue;
    }
    const waitFrom = Math.max(from, e.t - (e.queuedMs ?? 0));
    const waitTo = Math.min(to, e.t);
    const runFrom = Math.max(from, e.t);
    const runTo = Math.min(to, e.t + e.durationMs);
    const inWindow = e.t >= from && e.t <= to;
    if (waitTo <= waitFrom && runTo <= runFrom && !inWindow) continue;
    const acc = accOf(e);
    acc.ops += 1;
    if (runTo > runFrom) acc.runs.push([runFrom, runTo]);
    if (waitTo > waitFrom) acc.waits.push([waitFrom, waitTo]);
    if (!e.ok && inWindow) {
      acc.errorsByKind[e.error.kind] = (acc.errorsByKind[e.error.kind] ?? 0) + 1;
    }
  }

  return [...accs].map(([resource, acc]) => {
    const busyMs = unionLength(acc.runs);
    const waitMs = acc.waits.reduce((sum, [a, b]) => sum + (b - a), 0);
    return {
      resource,
      windowMs,
      ops: acc.ops,
      busyMs,
      utilization: windowMs === 0 ? 0 : busyMs / windowMs,
      waitMs,
      maxQueueDepth: maxDepth(acc.waits),
      meanQueueDepth: windowMs === 0 ? 0 : waitMs / windowMs,
      errors: Object.values(acc.errorsByKind).reduce((sum, n) => sum + n, 0),
      errorsByKind: acc.errorsByKind,
      ...gaugeFigures(acc.gauges, from),
    };
  });
}
