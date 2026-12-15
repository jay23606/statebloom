// Vitest setup file (see `vitest.config.ts`): fails the test that leaves a `popstate` listener on
// `window`. The package runs with `isolate: false`, so a history navigator that is never disposed
// outlives its test file and fires inside later files; this names the guilty test instead. Create
// navigators with `createTestHistoryNavigator()`, or call `dispose()` yourself.
import { beforeEach } from 'vitest';

type Listener = EventListenerOrEventListenerObject;
type WindowLike = Window & typeof globalThis;

const LIVE = Symbol.for('statebloom.router.test.livePopstateListeners');

/** Wraps the window's listener methods once per window (setup runs again for every test file). */
function livePopstateListeners(win: WindowLike): Set<Listener> {
  const holder = win as unknown as Record<symbol, Set<Listener> | undefined>;
  const known = holder[LIVE];
  if (known !== undefined) return known;
  const live = new Set<Listener>();
  const add = win.addEventListener;
  const remove = win.removeEventListener;
  win.addEventListener = function (this: unknown, ...args: Parameters<typeof add>) {
    if (args[0] === 'popstate') live.add(args[1] as Listener);
    return add.apply(this ?? win, args);
  };
  win.removeEventListener = function (this: unknown, ...args: Parameters<typeof remove>) {
    if (args[0] === 'popstate') live.delete(args[1] as Listener);
    return remove.apply(this ?? win, args);
  };
  holder[LIVE] = live;
  return live;
}

beforeEach(({ onTestFinished }) => {
  if (typeof window === 'undefined') return;
  const live = livePopstateListeners(window);
  // Registered before the test body, so it runs after every disposal the test registered.
  onTestFinished(() => {
    const leaked = [...live];
    if (leaked.length === 0) return;
    for (const listener of leaked) window.removeEventListener('popstate', listener);
    throw new Error(
      `${leaked.length} popstate listener(s) still on window after the test: dispose every ` +
        'history navigator (createTestHistoryNavigator() does it for you)'
    );
  });
});
