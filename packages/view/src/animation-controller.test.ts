// @vitest-environment happy-dom
// AnimationController lifecycle and wiring, without running Motion One's real `animate()`. Two seams
// make the controller testable:
//   1. An injected `AnimationEngine` (deterministic fake): the controller trusts an injected engine
//      and skips its WAAPI feature-detect, so tests resolve the `finished` promise on command.
//   2. The default engine with an element lacking `Element.animate` short-circuits to an
//      already-resolved handle (the same guard that honours `prefers-reduced-motion`); this suite
//      asserts that path directly.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MountHost } from './reactive-controller.js';
import { AnimationController, type AnimationEngine } from './animation-controller.js';

/** A promise whose resolution a test controls, standing in for Motion One's `finished`. */
function deferred<T = void>(): {
  promise: Promise<T>;
  reject: (reason?: unknown) => void;
  resolve: (value: T) => void;
} {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/**
 * A deterministic {@link AnimationEngine}: `animate` returns controls whose `finished` the test
 * resolves by hand and whose `stop` is a spy; `press`/`hover` record their calls and hand back
 * cleanup spies. Nothing here touches real WAAPI or Motion One.
 */
function fakeEngine() {
  const finished = deferred();
  const stop = vi.fn();
  const animate = vi.fn((_el: Element, _keyframes: unknown, _options?: unknown) => ({
    finished: finished.promise,
    stop,
  }));
  const pressCleanup = vi.fn();
  const hoverCleanup = vi.fn();
  const press = vi.fn((_el: Element, _onPressStart?: unknown, _options?: unknown) => pressCleanup);
  const hover = vi.fn((_el: Element, _onHoverStart?: unknown, _options?: unknown) => hoverCleanup);
  const engine = { animate, hover, press } as unknown as AnimationEngine;
  return { animate, engine, finished, hover, hoverCleanup, press, pressCleanup, stop };
}

/** Force `prefers-reduced-motion` to a known value (happy-dom has no real media engine). */
function stubReducedMotion(matches: boolean): void {
  vi.stubGlobal(
    'matchMedia',
    (query: string) =>
      ({
        matches,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList
  );
}

let el: HTMLElement;

beforeEach(() => {
  el = document.createElement('div');
  document.body.append(el);
  stubReducedMotion(false); // default: motion allowed unless a test opts into reduce
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe('AnimationController', () => {
  it('runs the engine for animate() and clears the animation once finished resolves', async () => {
    const { animate, engine, finished } = fakeEngine();
    const controller = new AnimationController(null, { engine });

    const handle = controller.animate(el, { opacity: [0, 1] });

    expect(animate).toHaveBeenCalledTimes(1);
    expect(animate.mock.calls[0]?.[0]).toBe(el);
    expect(controller.pending).toBe(1);

    finished.resolve();
    await handle.finished;

    expect(controller.pending).toBe(0);
  });

  it('spring() drives a spring transition through the engine', () => {
    const { animate, engine } = fakeEngine();
    const controller = new AnimationController(null, { engine });

    controller.spring(el, { y: [8, 0] });

    const options = animate.mock.calls[0]?.[2] as { type?: string } | undefined;
    expect(options?.type).toBe('spring');
  });

  it('cancel() stops the underlying animation and drops it from the pending set', () => {
    const { engine, stop } = fakeEngine();
    const controller = new AnimationController(null, { engine });

    const handle = controller.animate(el, { opacity: [0, 1] });
    expect(controller.pending).toBe(1);

    handle.cancel();
    expect(stop).toHaveBeenCalledTimes(1);
    expect(controller.pending).toBe(0);
  });

  it('honors prefers-reduced-motion: short-circuits without touching the engine', async () => {
    stubReducedMotion(true);
    const { animate, engine } = fakeEngine();
    const controller = new AnimationController(null, { engine });

    const handle = controller.animate(el, { opacity: [0, 1] });

    expect(animate).not.toHaveBeenCalled();
    expect(controller.pending).toBe(0);
    await expect(handle.finished).resolves.toBeUndefined();
  });

  it('degrades gracefully with the default engine when WAAPI is absent (no throw, instant finish)', async () => {
    // No injected engine, so the real Motion One engine is used. happy-dom implements
    // `Element.animate`, so the test stages its absence by shadowing it on this element. The
    // controller must short-circuit rather than call into WAAPI-based Motion One.
    const controller = new AnimationController(null);
    Object.defineProperty(el, 'animate', { value: undefined, configurable: true });
    expect(typeof el.animate).not.toBe('function'); // precondition: no WAAPI on this element

    const handle = controller.animate(el, { opacity: [0, 1] });

    expect(controller.pending).toBe(0);
    await expect(handle.finished).resolves.toBeUndefined();
  });

  it('binds a press gesture and tears it down on the returned cleanup (once)', () => {
    const { engine, press, pressCleanup } = fakeEngine();
    const controller = new AnimationController(null, { engine });
    const onPress = vi.fn();

    const cleanup = controller.press(el, onPress);
    expect(press).toHaveBeenCalledTimes(1);
    expect(press.mock.calls[0]?.[0]).toBe(el);

    cleanup();
    expect(pressCleanup).toHaveBeenCalledTimes(1);
    cleanup(); // idempotent — does not re-run the engine cleanup
    expect(pressCleanup).toHaveBeenCalledTimes(1);
  });

  it('binds a hover gesture and tears it down on stop()', () => {
    const { engine, hover, hoverCleanup } = fakeEngine();
    const controller = new AnimationController(null, { engine });

    controller.hover(el, () => {});
    expect(hover).toHaveBeenCalledTimes(1);

    controller.stop();
    expect(hoverCleanup).toHaveBeenCalledTimes(1);
  });

  it('hostDisconnected stops in-flight animations and removes gesture bindings', () => {
    const { engine, pressCleanup, stop } = fakeEngine();
    const host = new MountHost(() => {});
    const controller = new AnimationController(host, { engine });
    host.connect();

    controller.animate(el, { opacity: [0, 1] });
    controller.press(el, () => {});
    expect(controller.pending).toBe(1);

    host.disconnect();
    expect(stop).toHaveBeenCalledTimes(1);
    expect(pressCleanup).toHaveBeenCalledTimes(1);
    expect(controller.pending).toBe(0);
  });
});
