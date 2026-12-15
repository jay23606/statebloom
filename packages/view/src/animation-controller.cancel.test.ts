// @vitest-environment happy-dom
// With the real engine, Motion's `stop()` cancels the WAAPI animation, which fires no `finish`
// event, so the controller itself settles `handle.finished` on cancel()/stop().
import { afterEach, describe, expect, it } from 'vitest';
import { AnimationController } from './animation-controller.js';

afterEach(() => document.body.replaceChildren());

const settles = (p: Promise<void>, ms = 300): Promise<boolean> =>
  Promise.race([p.then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), ms))]);

function animated(c: AnimationController) {
  const el = document.createElement('div');
  document.body.append(el);
  return c.animate(el, { opacity: [1, 0] }, { duration: 5 });
}

describe('AnimationController (real engine): finished resolves after cancel()/stop()', () => {
  it('handle.cancel() resolves handle.finished and empties pending ', async () => {
    const c = new AnimationController(null);
    const handle = animated(c);
    expect(c.pending).toBe(1);
    handle.cancel();
    expect(c.pending).toBe(0);
    expect(await settles(handle.finished)).toBe(true);
  });

  it('controller.stop() resolves every in-flight handle and empties pending ', async () => {
    const c = new AnimationController(null);
    const handles = [animated(c), animated(c)];
    expect(c.pending).toBe(2);
    c.stop();
    expect(c.pending).toBe(0);
    for (const handle of handles) expect(await settles(handle.finished)).toBe(true);
  });
});
