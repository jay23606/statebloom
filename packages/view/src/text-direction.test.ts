/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from 'vitest';

import { resolveTextDirection } from './text-direction.js';

afterEach(() => {
  document.documentElement.removeAttribute('dir');
  document.body.replaceChildren();
  document.body.removeAttribute('dir');
});

describe('resolveTextDirection', () => {
  it('defaults to ltr for a null/undefined element', () => {
    expect(resolveTextDirection(null)).toBe('ltr');
    expect(resolveTextDirection(undefined)).toBe('ltr');
  });

  it('defaults to ltr for a detached element with no direction anywhere', () => {
    expect(resolveTextDirection(document.createElement('div'))).toBe('ltr');
  });

  it('reads a resolved rtl direction off the element itself (the browser path)', () => {
    const element = document.createElement('div');
    element.style.direction = 'rtl';
    document.body.append(element);
    expect(resolveTextDirection(element)).toBe('rtl');
  });

  it('reads a resolved ltr direction even when an rtl ancestor attribute is present', () => {
    document.documentElement.setAttribute('dir', 'rtl');
    const element = document.createElement('div');
    element.style.direction = 'ltr';
    document.body.append(element);
    expect(resolveTextDirection(element)).toBe('ltr');
  });

  it('inherits rtl from an ancestor `dir` attribute the element does not carry itself', () => {
    // The load-bearing case: `<html dir="rtl">` with nothing on the control. This is also the case
    // jsdom's computed style does not model (it returns `''` for an inherited `direction`), which is
    // exactly why the attribute walk exists — see the module header.
    document.documentElement.setAttribute('dir', 'rtl');
    const wrapper = document.createElement('div');
    const element = document.createElement('div');
    wrapper.append(element);
    document.body.append(wrapper);
    expect(element.getAttribute('dir')).toBeNull();
    expect(resolveTextDirection(element)).toBe('rtl');
  });

  it('honours the NEAREST ancestor `dir`, so an ltr island inside an rtl document stays ltr', () => {
    document.documentElement.setAttribute('dir', 'rtl');
    const island = document.createElement('div');
    island.setAttribute('dir', 'ltr');
    const element = document.createElement('div');
    island.append(element);
    document.body.append(island);
    expect(resolveTextDirection(element)).toBe('ltr');
  });

  it('treats an unrecognised or `auto` attribute value as ltr rather than throwing', () => {
    document.documentElement.setAttribute('dir', 'auto');
    const element = document.createElement('div');
    document.body.append(element);
    expect(resolveTextDirection(element)).toBe('ltr');
  });

  it('is case-insensitive about the attribute value', () => {
    document.documentElement.setAttribute('dir', 'RTL');
    const element = document.createElement('div');
    document.body.append(element);
    expect(resolveTextDirection(element)).toBe('rtl');
  });
});
