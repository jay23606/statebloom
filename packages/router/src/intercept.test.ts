import { describe, expect, it } from 'vitest';
import { shouldHandleLinkClick, shouldInterceptNavigateEvent } from './intercept.js';

const plainClick = {
  button: 0,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  defaultPrevented: false,
};

describe('shouldHandleLinkClick', () => {
  it('handles a plain same-origin left click', () => {
    expect(shouldHandleLinkClick(plainClick, { sameOrigin: true })).toBe(true);
  });
  it('ignores modified clicks (open in new tab)', () => {
    expect(shouldHandleLinkClick({ ...plainClick, metaKey: true }, { sameOrigin: true })).toBe(
      false
    );
    expect(shouldHandleLinkClick({ ...plainClick, ctrlKey: true }, { sameOrigin: true })).toBe(
      false
    );
    expect(shouldHandleLinkClick({ ...plainClick, shiftKey: true }, { sameOrigin: true })).toBe(
      false
    );
  });
  it('ignores middle-click', () => {
    expect(shouldHandleLinkClick({ ...plainClick, button: 1 }, { sameOrigin: true })).toBe(false);
  });
  it('ignores target=_blank, download, cross-origin, and already-prevented', () => {
    expect(shouldHandleLinkClick(plainClick, { sameOrigin: true, target: '_blank' })).toBe(false);
    expect(shouldHandleLinkClick(plainClick, { sameOrigin: true, download: true })).toBe(false);
    expect(shouldHandleLinkClick(plainClick, { sameOrigin: false })).toBe(false);
    expect(
      shouldHandleLinkClick({ ...plainClick, defaultPrevented: true }, { sameOrigin: true })
    ).toBe(false);
  });
});

describe('shouldInterceptNavigateEvent', () => {
  const base = {
    canIntercept: true,
    destinationSameDocument: false,
    hashChange: false,
    downloadRequest: null,
    formData: null,
    destinationSameOrigin: true,
  };
  it('intercepts a plain same-origin navigation', () => {
    expect(shouldInterceptNavigateEvent(base)).toBe(true);
  });
  it('never intercepts forms, downloads, fragment navigations, cross-origin, or non-interceptable', () => {
    expect(shouldInterceptNavigateEvent({ ...base, formData: {} })).toBe(false);
    expect(shouldInterceptNavigateEvent({ ...base, downloadRequest: 'file.pdf' })).toBe(false);
    expect(
      shouldInterceptNavigateEvent({ ...base, destinationSameDocument: true, hashChange: true })
    ).toBe(false);
    expect(shouldInterceptNavigateEvent({ ...base, destinationSameOrigin: false })).toBe(false);
    expect(shouldInterceptNavigateEvent({ ...base, canIntercept: false })).toBe(false);
  });
  it('intercepts a hashChange that is a document load, as WebKit reports a dropped fragment', () => {
    // `/login/link#token=…` -> `/login/link`: the destination has no fragment, so the platform
    // loads a new document unless the event is intercepted. The standard reports hashChange false
    // here; WebKit reports true while destination.sameDocument stays false.
    expect(shouldInterceptNavigateEvent({ ...base, hashChange: true })).toBe(true);
  });
});
