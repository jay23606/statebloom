// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  computed,
  effect,
  getNamedNodes,
  inspectNode,
  readonly,
  signal,
  subscribeNodeChanges,
  type Dispose,
  type NodeInspection,
} from './signals.js';

const disposers: Dispose[] = [];
afterEach(() => {
  for (const dispose of disposers.splice(0)) dispose();
  vi.useRealTimers();
});

function inspected(handle: object): NodeInspection {
  const node = inspectNode(handle);
  if (node === undefined) throw new Error('handle is not tracked');
  return node;
}

describe('inspectNode', () => {
  it('reports sources, dependents and the last change of a small graph', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    const count = signal(1, { name: 'count' });
    const doubled = computed(() => count() * 2, { name: 'doubled' });
    disposers.push(effect(() => void doubled(), { name: 'logger' }));

    const c = inspected(count);
    expect(c).toMatchObject({ kind: 'signal', name: 'count', value: 1, hasValue: true });
    expect(c.lastChange).toBeUndefined();
    expect(c.sources).toEqual([]);
    expect(c.dependents.map((d) => d.label)).toEqual(['doubled']);

    const d = inspected(doubled);
    expect(d).toMatchObject({ kind: 'computed', value: 2, hasValue: true });
    expect(d.sources.map((s) => s.label)).toEqual(['count']);
    expect(d.dependents.map((x) => x.label)).toEqual(['logger']);

    vi.setSystemTime(2000);
    count.set(5);
    expect(inspected(count).lastChange).toEqual({ value: 5, at: 2000 });
    expect(inspected(count).changeCount).toBe(1);
    expect(inspected(doubled).lastChange).toEqual({ value: 10, at: 2000 });
  });

  it('does not count a write skipped as unchanged, nor a recompute that produced an equal value', () => {
    const n = signal(1);
    const parity = computed(() => n() % 2);
    disposers.push(effect(() => void parity()));
    n.set(1);
    n.set(3); // parity stays 1
    expect(inspected(n).changeCount).toBe(1);
    expect(inspected(parity).changeCount).toBe(1); // only the first evaluation
    expect(inspected(parity).lastChange?.value).toBe(1);
    n.set(4); // parity 0
    expect(inspected(parity).changeCount).toBe(2);
    expect(inspected(parity).value).toBe(0);
  });

  it('follows a dependent that stops reading and a source that is swapped', () => {
    const useA = signal(true, { name: 'useA' });
    const a = signal('a', { name: 'a' });
    const b = signal('b', { name: 'b' });
    const pick = computed(() => (useA() ? a() : b()), { name: 'pick' });
    disposers.push(effect(() => void pick()));
    expect(inspected(pick).sources.map((s) => s.label)).toEqual(['useA', 'a']);
    useA.set(false);
    expect(inspected(pick).sources.map((s) => s.label)).toEqual(['useA', 'b']);
    expect(inspected(a).dependents).toEqual([]);
  });

  it('labels unnamed nodes and lets a ref walk the graph without the handle', () => {
    const base = signal(1, { name: 'base' });
    const anon = computed(() => base() + 1);
    disposers.push(effect(() => void anon()));
    const ref = inspected(base).dependents[0];
    expect(ref?.name).toBeUndefined();
    expect(ref?.label).toMatch(/^\(unnamed computed #\d+\)$/);
    expect(ref?.inspect().sources.map((s) => s.label)).toEqual(['base']);
  });

  it('does not recompute a stale computed while inspecting it', () => {
    const n = signal(1);
    const fn = vi.fn(() => n() + 1);
    const c = computed(fn);
    expect(c()).toBe(2);
    n.set(2);
    const before = fn.mock.calls.length;
    inspected(c);
    expect(fn.mock.calls.length).toBe(before);
  });

  it('resolves a readonly() view to its signal', () => {
    const s = signal(7, { name: 's' });
    expect(inspected(readonly(s)).label).toBe('s');
  });

  it('is undefined for a handle it did not produce', () => {
    expect(inspectNode(() => 1)).toBeUndefined();
  });
});

describe('in a production build', () => {
  it('keeps no registry: inspectNode, getNamedNodes and subscribeNodeChanges are inert', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.resetModules();
    try {
      const prod = await import('./signals.js');
      const s = prod.signal(1, { name: 'prod-signal' });
      const listener = vi.fn();
      prod.subscribeNodeChanges(listener)();
      s.set(2);
      expect(prod.inspectNode(s)).toBeUndefined();
      expect(prod.getNamedNodes()).toEqual([]);
      expect(listener).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });
});

describe('getNamedNodes / subscribeNodeChanges', () => {
  it('lists named, live nodes and drops a disposed effect', () => {
    const s = signal(0, { name: 'listed-signal' });
    const stop = effect(() => void s(), { name: 'listed-effect' });
    const labels = () => getNamedNodes().map((n) => n.label);
    expect(labels()).toEqual(expect.arrayContaining(['listed-signal', 'listed-effect']));
    stop();
    expect(labels()).not.toContain('listed-effect');
  });

  it('notifies on committed writes only, until unsubscribed', () => {
    const s = signal(0);
    const listener = vi.fn();
    const off = subscribeNodeChanges(listener);
    s.set(0);
    expect(listener).not.toHaveBeenCalled();
    s.set(1);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
    s.set(2);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
