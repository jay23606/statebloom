// @vitest-environment happy-dom
// scroll-restoration behavior across the three navigators. The Navigation API path
// inherits the platform default ("after-transition") and adds nothing; the History path scrolls a
// push/replace itself, so a forward SPA navigation does not leave the user mid-page; the memory
// navigator has no DOM, so scroll is meaningless there. These tests pin all three.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMemoryNavigator, createNavigationApiNavigator } from './navigator.js';
import { createTestHistoryNavigator as createHistoryNavigator } from './navigator.test.support.js';

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
  document.body.replaceChildren();
});

describe('createHistoryNavigator — scroll reconciliation (AC6)', () => {
  it('scrolls to the top of the document on a push navigation, matching the Navigation API default', () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    const nav = createHistoryNavigator();
    nav.navigate('/projects');
    expect(scrollTo).toHaveBeenCalledWith({ behavior: 'instant', left: 0, top: 0 });
  });

  it('scrolls to the top on a replace navigation too (a replace is still a new document position)', () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    const nav = createHistoryNavigator();
    nav.navigate('/login', { replace: true });
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it('does NOT scroll on a popstate traversal — the browser restores the saved position', () => {
    const nav = createHistoryNavigator();
    nav.navigate('/projects');
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(nav.getLocation().pathname).toBe('/projects');
    expect(scrollTo).not.toHaveBeenCalled();
  });

  // pushState/replaceState run no fragment navigation, so the navigator does its scroll:
  // a fragment URL scrolls to its target element, never to the top.
  it('a hash-only navigation scrolls the fragment target into view, never to the top', async () => {
    document.body.innerHTML = '<h2 id="section">Section</h2>';
    const target = document.getElementById('section')!;
    const scrollIntoView = vi.spyOn(target, 'scrollIntoView').mockImplementation(() => undefined);
    const nav = createHistoryNavigator();
    nav.navigate('/projects');
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    nav.navigate('#section');
    await Promise.resolve();
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollTo).not.toHaveBeenCalled();
    document.body.innerHTML = '';
  });

  it('the fragment target is resolved against the view subscribers mounted, not the outgoing one', async () => {
    document.body.innerHTML = '<h2 id="old">Outgoing</h2>';
    const nav = createHistoryNavigator();
    nav.navigate('/a');
    // A subscriber that mounts the destination synchronously inside the emit, as the host does.
    nav.subscribe(() => {
      document.body.innerHTML = '<h2 id="fresh">Destination</h2>';
    });
    const proto = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => undefined);
    nav.navigate('/b#fresh');
    await Promise.resolve();
    expect(proto).toHaveBeenCalledTimes(1);
    expect(proto.mock.contexts[0]).toBe(document.getElementById('fresh'));
    document.body.innerHTML = '';
  });

  it('a same-document fragment with no element scrolls nowhere; another path starts at the top', async () => {
    const nav = createHistoryNavigator();
    nav.navigate('/projects');
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    nav.navigate('#missing');
    await Promise.resolve();
    expect(scrollTo).not.toHaveBeenCalled();
    nav.navigate('/elsewhere#missing');
    await Promise.resolve();
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });
});

describe('createMemoryNavigator — no DOM, so no scroll (AC6)', () => {
  it('never touches window.scrollTo', () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    const nav = createMemoryNavigator(['/a']);
    nav.navigate('/b');
    nav.go(-1);
    expect(scrollTo).not.toHaveBeenCalled();
  });
});

describe('createNavigationApiNavigator — platform default preserved (AC6)', () => {
  it('intercepts with NO scroll option, so the platform "after-transition" restoration applies', () => {
    const listeners = new Map<string, (e: unknown) => void>();
    const fakeNav = {
      addEventListener: (type: string, fn: (e: unknown) => void) => listeners.set(type, fn),
      currentEntry: { getState: () => null, url: 'https://example.test/a' },
      navigate: vi.fn(),
    } as unknown as Navigation;
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    createNavigationApiNavigator(fakeNav);
    const intercept = vi.fn();
    listeners.get('navigate')!({
      canIntercept: true,
      destination: { url: `${window.location.origin}/b` },
      downloadRequest: null,
      formData: null,
      hashChange: false,
      intercept,
    });
    expect(intercept).toHaveBeenCalledTimes(1);
    // No custom scroll behavior is passed, and the navigator does not scroll by hand.
    expect(intercept).toHaveBeenCalledWith();
    expect(scrollTo).not.toHaveBeenCalled();
  });
});

// A subscriber that redirects during `emit` supersedes the navigation, so the original fragment's
// element must not be scrolled into the view it redirected to.
describe('createHistoryNavigator — a redirect during emit cancels the fragment scroll', () => {
  it('does not scroll the fragment of a navigation replaced during emit', async () => {
    document.body.innerHTML = '<h2 id="orig">Orig</h2>';
    const orig = document.getElementById('orig')!;
    const scrollIntoView = vi.spyOn(orig, 'scrollIntoView').mockImplementation(() => undefined);
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    const nav = createHistoryNavigator();
    nav.subscribe(() => {
      if (nav.getLocation().hash === '#orig') nav.navigate('/login', { replace: true });
    });
    nav.navigate('/page#orig');
    await Promise.resolve();
    await Promise.resolve();
    expect(nav.getLocation().pathname).toBe('/login');
    expect(scrollIntoView).not.toHaveBeenCalled();
    document.body.replaceChildren();
  });
});

// A platform fragment navigation also moves the sequential-focus starting point to the target;
// pushState does not, so the navigator does it, without a second scroll.
describe('createHistoryNavigator — fragment target takes the focus starting point', () => {
  it('focuses a non-focusable target transiently and without scrolling again', async () => {
    document.body.innerHTML =
      '<a id="toc" href="#section">Section</a><h2 id="section">Section</h2>';
    const target = document.getElementById('section')!;
    vi.spyOn(target, 'scrollIntoView').mockImplementation(() => undefined);
    const focus = vi.spyOn(target, 'focus');
    document.getElementById('toc')!.focus();
    const nav = createHistoryNavigator();
    nav.navigate('/projects');
    nav.navigate('#section');
    await Promise.resolve();
    expect(document.activeElement).toBe(target);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(target.getAttribute('tabindex')).toBe('-1');
    document.getElementById('toc')!.focus();
    expect(target.hasAttribute('tabindex')).toBe(false);
  });

  it('leaves the tabindex of an already focusable target alone', async () => {
    document.body.innerHTML = '<a name="anchor" id="anchor" tabindex="0">Anchor</a>';
    const target = document.getElementById('anchor')!;
    vi.spyOn(target, 'scrollIntoView').mockImplementation(() => undefined);
    const nav = createHistoryNavigator();
    nav.navigate('#anchor');
    await Promise.resolve();
    expect(document.activeElement).toBe(target);
    expect(target.getAttribute('tabindex')).toBe('0');
  });

  it('does not move focus when the fragment has no element, or for a redirected navigation', async () => {
    document.body.innerHTML = '<button id="b">B</button><h2 id="orig">Orig</h2>';
    const button = document.getElementById('b')!;
    button.focus();
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    const nav = createHistoryNavigator();
    nav.navigate('#missing');
    await Promise.resolve();
    expect(document.activeElement).toBe(button);
    nav.subscribe(() => {
      if (nav.getLocation().hash === '#orig') nav.navigate('/login', { replace: true });
    });
    nav.navigate('/page#orig');
    await Promise.resolve();
    await Promise.resolve();
    expect(document.activeElement).toBe(button);
  });
});
