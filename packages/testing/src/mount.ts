// Fixture mount/cleanup. Every fixture created via `mount`/`mountElement` is tracked in a
// module-level set so `cleanup()` can remove exactly the fixtures created since the last cleanup —
// mirroring Testing Library's auto-cleanup, but for arbitrary custom elements rather than a
// framework-rendered tree.
/**
 * What {@link mount} and {@link mountElement} return: the mounted element and a way to remove it.
 */
export interface MountHandle<E extends HTMLElement = HTMLElement> {
  /** The mounted element, typed from the tag (through `HTMLElementTagNameMap`) or the class. */
  readonly el: E;
  /** Remove this fixture from the DOM (idempotent) and drop it from the cleanup set. */
  unmount(): void;
}

/** Options of {@link mount}. */
export interface MountOptions {
  /** Where to append (default: a fresh container under document.body). */
  readonly parent?: ParentNode;
}

interface Fixture {
  /** The container `mount()` created for this fixture, if any. `mountElement`/an explicit `parent`
   *  never get one — there is nothing of ours to clean up beyond `el` itself. */
  readonly container: HTMLElement | null;
  readonly el: HTMLElement;
}

const fixtures = new Set<Fixture>();

function removeFixture(fixture: Fixture): void {
  fixture.el.remove();
  fixture.container?.remove();
}

function track<E extends HTMLElement>(el: E, container: HTMLElement | null): MountHandle<E> {
  const fixture: Fixture = { el, container };
  fixtures.add(fixture);
  return {
    el,
    unmount(): void {
      if (!fixtures.has(fixture)) return; // idempotent
      removeFixture(fixture);
      fixtures.delete(fixture);
    },
  };
}

/**
 * Create an element, append it (connecting it), and track it for `cleanup()`. Pass a tag, or a
 * registered custom-element class (`new Class()` creates the element). `el` is typed from
 * `HTMLElementTagNameMap` for a tag listed there (`mount('input').el` is an `HTMLInputElement`),
 * and as the class's instance type for a class; any other tag gives an `HTMLElement`.
 */
export function mount<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  opts?: MountOptions
): MountHandle<HTMLElementTagNameMap[K]>;
export function mount(tag: string, opts?: MountOptions): MountHandle;
export function mount<E extends HTMLElement>(
  ctor: new () => E,
  opts?: MountOptions
): MountHandle<E>;
export function mount(
  tagOrCtor: string | (new () => HTMLElement),
  opts: MountOptions = {}
): MountHandle {
  const el = typeof tagOrCtor === 'string' ? document.createElement(tagOrCtor) : new tagOrCtor();
  return mountElement(el, opts);
}

/** Same, for an element you already constructed (e.g. via `document.createElement` + props). */
export function mountElement<E extends HTMLElement>(
  el: E,
  opts: MountOptions = {}
): MountHandle<E> {
  if (opts.parent) {
    opts.parent.append(el);
    return track(el, null);
  }
  // No explicit parent: give this fixture its own container so it never shares a DOM parent with
  // another fixture — the isolation `cleanup()` is meant to guarantee.
  const container = document.createElement('div');
  document.body.append(container);
  container.append(el);
  return track(el, container);
}

/** Remove every fixture mounted since the last cleanup (disconnecting each). Safe to call twice. */
export function cleanup(): void {
  for (const fixture of fixtures) {
    try {
      removeFixture(fixture);
    } catch {
      // Failure-safe: one fixture's removal throwing must not strand the rest — keep tearing
      // down every other tracked fixture regardless.
    }
  }
  fixtures.clear();
}

/**
 * Register `cleanup()` as an afterEach hook (opt-in; mirrors Testing Library's auto-cleanup).
 *
 * Reaches for a global `afterEach` (Vitest's `globals: true`, Jest's default globals, …) at call
 * time rather than importing a test framework — this is what keeps the package dependency-free and
 * usable under any runner that exposes one. If none is found, throws with the manual alternative
 * instead of silently doing nothing.
 */
export function registerAutoCleanup(): void {
  const globalAfterEach = (globalThis as { afterEach?: (fn: () => void) => void }).afterEach;
  if (typeof globalAfterEach !== 'function') {
    throw new Error(
      "@statebloom/testing: registerAutoCleanup() needs a global afterEach(fn) — e.g. Vitest's " +
        "`test.globals: true`, or Jest's default globals. If your runner doesn't expose one, call " +
        '`afterEach(cleanup)` (or the equivalent teardown hook) directly instead.'
    );
  }
  globalAfterEach(cleanup);
}
