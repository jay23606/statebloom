// The `defineView` lifecycle for each create/define/connect order: which platform callbacks fire,
// how often, and how many renders one signal change causes. Every engine follows the specification
// in every order: one constructor, one `connectedCallback`, one render effect.
import { describe, expect, it } from 'vitest';
import { freshTag } from '@statebloom/testing';
import { LIFECYCLE_ORDERS, recordLifecycle } from './define-view-late-define.test.support.js';

describe('defineView lifecycle by create/define/connect order', () => {
  it.each(LIFECYCLE_ORDERS)('$steps follows the specification', ({ steps, spec }) => {
    expect(recordLifecycle(steps, freshTag('sb-test-late-define'))).toEqual({
      events: spec,
      perChange: { commits: 1, renders: 1 },
    });
  });
});
