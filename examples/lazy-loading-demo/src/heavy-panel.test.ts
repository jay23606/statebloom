// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { HEAVY_PANEL_TAG, defineHeavyPanel } from './heavy-panel.js';

afterEach(() => {
  document.body.replaceChildren();
});

describe("heavy-panel (the demo's lazily-loaded chunk)", () => {
  it('registers under HEAVY_PANEL_TAG and renders its content once mounted', () => {
    defineHeavyPanel();
    const el = document.createElement(HEAVY_PANEL_TAG);
    document.body.append(el);
    expect(el.textContent).toContain('Heavy panel loaded.');
  });
});
