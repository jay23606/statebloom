// @vitest-environment happy-dom
// A render scheduled from inside a traced op shows up in that op's trace: `view:flush` (child of the
// op, with the scheduler wait as `queuedMs`) and `view:commit` (child of the flush). Outside a
// recorded traced op, nothing is emitted. The span code loads asynchronously after the hosts
// (`flush-trace.ts`), so every suite here waits for that load before it schedules anything, except
// the one that pins what happens before it.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, freshTag, mountElement } from '@statebloom/testing';
import { html } from 'lit-html';
import { createTraceBuffer, traced, type TraceBuffer, type TraceEvent } from '@statebloom/observe';
import { defineView } from './define-view.js';
import { MountHost } from './reactive-controller.js';

afterEach(cleanup);

// The hosts imported above started loading the span code when they were evaluated.
beforeAll(() => vi.dynamicImportSettled());

/** The traced op's settings: a logical clock where every read is a later instant. */
function settings(): { clock: () => number; newId: () => string; now: () => number } {
  let tick = 0;
  let id = 0;
  return { clock: () => ++tick, now: () => 1000, newId: () => `id${++id}` };
}

function only(buffer: TraceBuffer, op: string): TraceEvent {
  const found = buffer.all().filter((e) => e.op === op);
  expect(found).toHaveLength(1);
  return found[0]!;
}

/** Run `schedule` inside a traced op named `op`, then run the queued flushes afterwards. */
async function scheduleInside(
  buffer: TraceBuffer,
  options: { enabled?: boolean },
  schedule: () => void
): Promise<void> {
  await traced('store', 'frame', {}, buffer.sink, async () => schedule(), {
    ...settings(),
    ...options,
  });
}

describe('MountHost flush spans', () => {
  function setup(render: () => void = () => {}): { flushAll: () => void; host: MountHost } {
    const queue: Array<() => void> = [];
    const host = new MountHost(render, (flush) => queue.push(flush));
    host.connect();
    const flushAll = (): void => {
      while (queue.length > 0) queue.shift()!();
    };
    flushAll(); // the initial render: scheduled outside any traced op
    return { host, flushAll };
  }

  it('joins the trace of the op that requested the update, in one chain', async () => {
    const buffer = createTraceBuffer();
    const { host, flushAll } = setup();
    await scheduleInside(buffer, {}, () => host.requestUpdate());
    expect(buffer.all().map((e) => e.op)).toEqual(['frame']);

    flushAll();
    const frame = only(buffer, 'frame');
    const flush = only(buffer, 'flush');
    const commit = only(buffer, 'commit');
    expect([flush.boundary, commit.boundary]).toEqual(['view', 'view']);
    expect(flush).toMatchObject({ traceId: frame.traceId, parentId: frame.spanId, ok: true });
    expect(commit).toMatchObject({ traceId: frame.traceId, parentId: flush.spanId, ok: true });
    // The flush waited in the scheduler; the commit starts right away inside it.
    expect(flush.queuedMs).toBeGreaterThan(0);
    expect(commit.queuedMs).toBeUndefined();
    expect(buffer.criticalPath(frame.traceId)?.steps.map((s) => s.event.op)).toContain('commit');
  });

  it('records a failed render on both spans and still rejects the flush', async () => {
    const buffer = createTraceBuffer();
    let fail = false;
    const { host, flushAll } = setup(() => {
      if (fail) throw new Error('render failed');
    });
    await scheduleInside(buffer, {}, () => {
      fail = true;
      host.requestUpdate();
    });
    expect(flushAll).toThrow('render failed');
    expect(only(buffer, 'commit')).toMatchObject({ ok: false });
    expect(only(buffer, 'flush')).toMatchObject({ ok: false });
  });

  it('emits nothing, and renders normally, when the op is not traced', async () => {
    const buffer = createTraceBuffer();
    let renders = 0;
    const { host, flushAll } = setup(() => (renders += 1));
    const before = renders;
    await scheduleInside(buffer, { enabled: false }, () => host.requestUpdate());
    flushAll();
    expect(renders).toBe(before + 1);
    expect(buffer.all()).toHaveLength(0);
  });

  it('emits nothing for an update requested outside any traced op', async () => {
    const buffer = createTraceBuffer();
    const { host, flushAll } = setup();
    host.requestUpdate();
    flushAll();
    expect(buffer.all()).toHaveLength(0);
  });

  it('does not carry a trace over to the next update', async () => {
    const buffer = createTraceBuffer();
    const { host, flushAll } = setup();
    await scheduleInside(buffer, {}, () => host.requestUpdate());
    flushAll();
    const spans = buffer.all().length;
    host.requestUpdate();
    flushAll();
    expect(buffer.all()).toHaveLength(spans);
  });
});

describe('loading the span code', () => {
  afterEach(() => {
    vi.doUnmock('./flush-trace-impl.js');
    vi.resetModules();
  });

  it('loses the spans of an update scheduled before the code has loaded, and records later ones', async () => {
    const held = Promise.withResolvers<void>();
    vi.resetModules();
    vi.doMock('./flush-trace-impl.js', async (importOriginal) => {
      await held.promise;
      return importOriginal();
    });
    // Fresh copies (a dynamic import is the only way to re-evaluate a module after the reset), so
    // the hosts start the held load now and share one observe with it.
    const observe = await import('@statebloom/observe');
    const { MountHost: FreshMountHost } = await import('./reactive-controller.js');

    const buffer = observe.createTraceBuffer();
    const queue: Array<() => void> = [];
    let renders = 0;
    const host = new FreshMountHost(
      () => (renders += 1),
      (flush) => queue.push(flush)
    );
    host.connect();
    const flushAll = (): void => {
      while (queue.length > 0) queue.shift()!();
    };
    flushAll();
    const traceUpdate = (): Promise<void> =>
      observe.traced(
        'store',
        'frame',
        {},
        buffer.sink,
        async () => host.requestUpdate(),
        settings()
      );

    // Before the load settles: the update renders, but untraced.
    await traceUpdate();
    flushAll();
    expect(renders).toBe(2);
    expect(buffer.all().map((e) => e.op)).toEqual(['frame']);

    held.resolve();
    await vi.dynamicImportSettled();

    await traceUpdate();
    flushAll();
    expect(renders).toBe(3);
    const frames = buffer.all().filter((e) => e.op === 'frame');
    expect(frames).toHaveLength(2);
    const flush = only(buffer, 'flush');
    expect(flush).toMatchObject({ traceId: frames[1]!.traceId, parentId: frames[1]!.spanId });
    expect(only(buffer, 'commit')).toMatchObject({ parentId: flush.spanId });
  });
});

describe('defineView commit spans', () => {
  it('joins the trace of the op that scheduled the commit', async () => {
    const buffer = createTraceBuffer();
    const queue: Array<() => void> = [];
    const tag = freshTag('sb-trace-view');
    defineView({
      tag,
      schedule: (flush) => queue.push(flush),
      state: () => ({}),
      template: () => html`<i>x</i>`,
    });
    const el = document.createElement(tag) as HTMLElement & { requestUpdate(): void };
    mountElement(el, { parent: document.body });
    while (queue.length > 0) queue.shift()!(); // the initial commit

    await scheduleInside(buffer, {}, () => el.requestUpdate());
    expect(queue).toHaveLength(1);
    queue.shift()!();

    const frame = only(buffer, 'frame');
    const flush = only(buffer, 'flush');
    const commit = only(buffer, 'commit');
    expect(flush).toMatchObject({ traceId: frame.traceId, parentId: frame.spanId });
    expect(flush.queuedMs).toBeGreaterThan(0);
    expect(commit).toMatchObject({ traceId: frame.traceId, parentId: flush.spanId });
  });

  it('emits nothing for a commit scheduled outside any traced op', () => {
    const buffer = createTraceBuffer();
    const queue: Array<() => void> = [];
    const tag = freshTag('sb-trace-view');
    defineView({
      tag,
      schedule: (flush) => queue.push(flush),
      state: () => ({}),
      template: () => html`<i>x</i>`,
    });
    const el = document.createElement(tag) as HTMLElement & { requestUpdate(): void };
    mountElement(el, { parent: document.body });
    el.requestUpdate();
    while (queue.length > 0) queue.shift()!();
    expect(buffer.all()).toHaveLength(0);
  });
});
