// @vitest-environment happy-dom
// Public names an adopter needs from this package's entry points. The type assertions are
// enforced by `tsc` (this package's tsconfig covers `src/**/*`, test files included); the runtime
// assertions keep the file a test vitest executes.
import { describe, expect, it } from 'vitest';
import type { ProjectionDelta as BoundariesProjectionDelta } from '@statebloom/boundaries';
import * as root from './index.js';
import type { DeltaSink, ProjectionDelta } from './index.js';
import type * as overlays from './overlays/index.js';
import * as view from './view.js';

type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

describe('flush-loop error classes', () => {
  it('root and /view export both error classes the runtime throws', () => {
    for (const entry of [root, view] as const) {
      expect(entry.DefineViewFlushLoopError.prototype).toBeInstanceOf(Error);
      expect(entry.MountHostFlushLoopError.prototype).toBeInstanceOf(Error);
    }
    expect(root.MountHostFlushLoopError).toBe(view.MountHostFlushLoopError);
    expect(root.DefineViewFlushLoopError).toBe(view.DefineViewFlushLoopError);
  });

  it('a MountHost flush loop throws the exported class', () => {
    const host = new root.MountHost(() => {});
    host.addController({ hostUpdated: () => host.requestUpdate() });
    expect(() => host.connect()).toThrow(root.MountHostFlushLoopError);
  });
});

describe('ProjectionDelta re-export', () => {
  it('the root names the same delta type DeltaSink.apply takes', () => {
    const same: Equals<ProjectionDelta<string>, BoundariesProjectionDelta<string>> = true;
    const applied: Equals<
      Parameters<DeltaSink<string>['apply']>[0],
      ProjectionDelta<string>
    > = true;
    expect([same, applied]).toEqual([true, true]);
  });
});

describe('HTMLElementTagNameMap', () => {
  it('the default-prefix tags resolve to their element classes', () => {
    const accordion: Equals<HTMLElementTagNameMap['sb-accordion'], root.AccordionElement> = true;
    const radio: Equals<HTMLElementTagNameMap['sb-radio-group'], root.RadioGroupElement> = true;
    const toggle: Equals<HTMLElementTagNameMap['sb-toggle'], root.ToggleElement> = true;
    const resizable: Equals<HTMLElementTagNameMap['sb-resizable'], root.ResizableElement> = true;
    const select: Equals<HTMLElementTagNameMap['sb-select-item'], overlays.SelectItemElement> =
      true;
    const overlay: Equals<HTMLElementTagNameMap['sb-overlay'], overlays.OverlayElement> = true;
    const tooltip: Equals<HTMLElementTagNameMap['sb-tooltip'], overlays.TooltipElement> = true;
    expect([accordion, radio, toggle, resizable, select, overlay, tooltip]).not.toContain(false);
  });
});
