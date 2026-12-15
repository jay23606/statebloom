// A defineView component wired to be profiled (render count/time in the render HUD)
// and inspected (declared inputs + state metadata in the inspector), with a redacted secret input.
// The docs walk through opening the HUD (⌥⇧P) and inspector (⌥⇧I) against this component.
import { defineView, html, signal } from '@statebloom/view';

export const INSTRUMENTED_VIEW_TAG = 'devtools-instrumented-view';

defineView({
  tag: INSTRUMENTED_VIEW_TAG,
  devtools: { redact: ['apiKey'] },
  properties: { apiKey: 'sk-demo-secret', greeting: 'Hello' },
  props: { count: 0 },
  state: () => ({ clicks: signal(0) }),
  template: (state, inputs) => html`
    <button @click=${() => state.clicks.set(state.clicks() + 1)}>
      ${inputs.greeting()} — clicked ${state.clicks()} (count=${inputs.count()})
    </button>
  `,
});
