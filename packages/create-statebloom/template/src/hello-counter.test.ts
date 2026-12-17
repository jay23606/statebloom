// @vitest-environment happy-dom
// The "hello world" authored-with-defineView demonstration. Mirrors @statebloom/view's own
// hello-view.test.ts style/assertions, adapted only for this file's import path, so the scaffold's
// counter behaves exactly like StateBloom's own. Uses @statebloom/testing for fixture
// mount/cleanup, the pattern this scaffold recommends to every adopter, so a scaffolded app's first
// test shows the supported way to test a component.
import { describe, expect, it } from 'vitest';
import { mount, registerAutoCleanup } from '@statebloom/testing';
// Importing the module registers `<sb-hello-counter>`: its `defineView` call runs at top level.
import { HELLO_COUNTER_TAG } from './hello-counter.js';

registerAutoCleanup();

describe('hello-counter (defineView demonstration)', () => {
  it('renders its initial count and increments on click — entirely from one defineView call', () => {
    const { el } = mount(HELLO_COUNTER_TAG);

    const button = el.querySelector('button')!;
    expect(button.textContent).toContain('count is 0');

    button.click();
    expect(el.querySelector('button')?.textContent).toContain('count is 1');
    button.click();
    expect(el.querySelector('button')?.textContent).toContain('count is 2');
  });
});
