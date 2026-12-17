// @vitest-environment happy-dom
// The Tools page's devtools sample (./tools.ts) installs the panels in development only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTodoStore } from '../local-store-todo.js';
import { startDevtools } from './tools.js';

afterEach(() => {
  vi.unstubAllEnvs();
  document.body.replaceChildren();
});

describe('the Tools page devtools sample', () => {
  it('installs the time-travel panel over the store in development', async () => {
    await startDevtools(createTodoStore().store);
    expect(document.body.querySelector('sb-time-travel-panel')).not.toBeNull();
  });

  it('installs nothing when import.meta.env.DEV is false', async () => {
    vi.stubEnv('DEV', false);
    await startDevtools(createTodoStore().store);
    expect(document.body.children).toHaveLength(0);
  });
});
