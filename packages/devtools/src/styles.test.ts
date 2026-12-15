/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ensureInspectorStyles } from './styles.js';

// Clear <head> on both sides: a sibling file sharing this document under `isolate: false`
// may already have injected the idempotent style (which would hide the nonce), and this file's
// nonce <meta>/<script> nodes must not reach later files.
beforeEach(() => {
  document.head.replaceChildren();
});
afterEach(() => {
  document.head.replaceChildren();
});

describe('devtools <style> injection under a strict CSP', () => {
  it('carries the page nonce from <meta property="csp-nonce">', () => {
    const meta = document.createElement('meta');
    meta.setAttribute('property', 'csp-nonce');
    meta.setAttribute('nonce', 'abc123');
    document.head.append(meta);
    ensureInspectorStyles();
    expect(document.getElementById('sb-devtools-inspector-styles')?.getAttribute('nonce')).toBe(
      'abc123'
    );
  });

  it('carries the nonce of an existing nonced <script> or <style>', () => {
    const script = document.createElement('script');
    script.setAttribute('nonce', 'from-script');
    document.head.append(script);
    ensureInspectorStyles();
    expect(document.getElementById('sb-devtools-inspector-styles')?.getAttribute('nonce')).toBe(
      'from-script'
    );
  });

  it('adds no nonce attribute when the page has none', () => {
    ensureInspectorStyles();
    expect(document.getElementById('sb-devtools-inspector-styles')?.hasAttribute('nonce')).toBe(
      false
    );
  });
});
