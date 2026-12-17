// @vitest-environment happy-dom
// The "hello world" authored-with-defineView demonstration. Uses @statebloom/testing for fixture
// mount/cleanup, the pattern this scaffold recommends to every adopter, so a scaffolded app's first
// test shows the supported way to test a component.
// The docs site's Testing guide prints the code between the docgen-example markers.
// docgen-example:start mount-test
import { describe, expect, it } from 'vitest';
import { mount, registerAutoCleanup, settle } from '@statebloom/testing';
// Importing the module registers `<sb-hello-counter>`: its `defineView` call runs at top level.
import { HELLO_COUNTER_TAG } from './hello-counter.js';

// Removes every element `mount` added after each test (needs Vitest's `globals: true`).
registerAutoCleanup();

describe('hello-counter (defineView demonstration)', () => {
  it('renders its initial count and increments on click — entirely from one defineView call', async () => {
    const { el } = mount(HELLO_COUNTER_TAG);

    const button = el.querySelector('button')!;
    expect(button.textContent).toContain('count is 0');

    button.click();
    // Waits for a scheduled render to commit. The default schedule renders inside the click, so
    // here it changes nothing; it keeps the test right under a scheduler that renders on a
    // microtask.
    await settle();
    expect(el.querySelector('button')?.textContent).toContain('count is 1');
    button.click();
    await settle();
    expect(el.querySelector('button')?.textContent).toContain('count is 2');
  });
});
// docgen-example:end mount-test
