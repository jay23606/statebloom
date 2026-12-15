// @vitest-environment happy-dom
// The devtools demo mounts `@statebloom/devtools`'s time-travel panel over the demo log. This
// drives the panel's ARIA slider (`setStep`) and asserts the reconstructed projection at each
// historical step. `mountDemoTimeTravelPanel` assigns `source` directly on the panel instance it
// creates, so there is no shared state to tear down between tests beyond the DOM.
import { afterEach, describe, expect, it } from 'vitest';
import { DEVTOOLS_PANEL_TAG, mountDemoTimeTravelPanel } from './devtools-panel';

afterEach(() => {
  document.body.replaceChildren();
});

function projection(el: HTMLElement): string {
  return el.querySelector('[data-testid="dev.timeTravel.projection"]')?.textContent ?? '';
}

describe('devtools-demo consumes the productized time-travel panel', () => {
  it('mounts <sb-time-travel-panel> at the latest step, showing both demo entities', () => {
    const el = mountDemoTimeTravelPanel();
    expect(el.tagName.toLowerCase()).toBe(DEVTOOLS_PANEL_TAG);
    expect(el.querySelector('[data-testid="dev.timeTravel.step"]')?.textContent).toContain('4 / 4');
    // demo-task-a ends 'blocked', demo-task-b ends 'done' at the fully-applied step.
    expect(projection(el)).toContain('demo-task-a');
    expect(projection(el)).toContain('blocked');
    expect(projection(el)).toContain('done');
  });

  it('reconstructs each historical projection as the slider steps back through the intent log', () => {
    const el = mountDemoTimeTravelPanel();

    el.setStep(0); // base only, nothing applied — both tasks 'todo'
    expect(projection(el)).toContain('todo');
    expect(projection(el)).not.toContain('blocked');

    el.setStep(1); // only i1 (A→in-progress) applied
    expect(projection(el)).toContain('in-progress');

    el.setStep(3); // i3 (A→blocked) applied, i4 (B→done) not yet
    expect(projection(el)).toContain('blocked');
    expect(projection(el)).not.toContain('done');
  });
});
