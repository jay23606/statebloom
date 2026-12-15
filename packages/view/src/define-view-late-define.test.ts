// @vitest-environment happy-dom
//
// The `defineView` lifecycle for each create/define/connect order under happy-dom, against what the
// specification gives; `define-view-late-define.browser.test.ts` checks every order in Chromium,
// Firefox and WebKit.
import { describe, expect, it } from 'vitest';
import { freshTag } from '@statebloom/testing';
import { LIFECYCLE_ORDERS, recordLifecycle } from './define-view-late-define.test.support.js';

// Create, define, connect is covered only in real engines: happy-dom 21 queues `connectedCallback`
// twice when it upgrades an element on connect.
const [normal, , createConnectDefine] = LIFECYCLE_ORDERS;

describe('defineView lifecycle by create/define/connect order (happy-dom)', () => {
  it.each([normal!, createConnectDefine!])(
    '$steps follows the specification',
    ({ steps, spec }) => {
      expect(recordLifecycle(steps, freshTag('sb-test-late-define'))).toEqual({
        events: spec,
        perChange: { commits: 1, renders: 1 },
      });
    }
  );
});
