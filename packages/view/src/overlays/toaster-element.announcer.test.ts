/** @vitest-environment jsdom */
// The toaster stack container must not carry its own `aria-live` on top of each toast's implicit
// live region (`role="alert"`/`role="status"`): two simultaneous regions risk a duplicate
// announcement. See `toaster-element.ts`'s module header for why the per-toast role stays (it is
// pinned by `toaster-element.a11y.test.ts`'s `alertOf`/`statusOf` selectors) and the container has
// no live region. Adding that attribute back fails this test.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ToasterElement } from './toaster-element.js';
import { toast } from './toast.js';

beforeAll(() => {
  if (!customElements.get('sb-toaster')) {
    customElements.define('sb-toaster', ToasterElement);
  }
});

afterEach(() => {
  document.body.replaceChildren();
});

describe('ToasterElement — no redundant container-level aria-live', () => {
  it('the stack container does not declare its own aria-live; each toast is its own live region via role', () => {
    const el = document.createElement('sb-toaster') as ToasterElement;
    document.body.append(el);
    toast.error('Something went wrong');

    const container = el.querySelector('[role="region"]');
    expect(container).not.toBeNull();
    expect(container?.hasAttribute('aria-live')).toBe(false);

    const alert = el.querySelector('[role="alert"]');
    expect(alert).not.toBeNull();
    expect(alert?.textContent).toContain('Something went wrong');
  });
});
