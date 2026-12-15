/** @vitest-environment jsdom */
// a11y coverage for the generic Skeleton primitive. A skeleton is purely decorative: the contract is
// that it stays out of the accessibility tree entirely (aria-hidden), unlike Spinner, which is the
// accessible loading announcement.
import { afterEach, describe, expect, it } from 'vitest';
import { render } from '@statebloom/view';
import { skeleton, skeletonClass } from './skeleton.js';

let container: HTMLDivElement;

function mount(node: unknown): HTMLElement {
  container = document.createElement('div');
  document.body.append(container);
  render(node, container);
  return container.firstElementChild as HTMLElement;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('skeleton — semantics', () => {
  it('is aria-hidden (decorative, not an accessible loading announcement)', () => {
    const el = mount(skeleton());
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(el.hasAttribute('role')).toBe(false);
  });

  it('applies data-testid passthrough, and omits it when absent', () => {
    expect(mount(skeleton({ testId: 'row.skeleton' })).getAttribute('data-testid')).toBe(
      'row.skeleton'
    );
    expect(mount(skeleton()).hasAttribute('data-testid')).toBe(false);
  });
});

describe('skeletonClass — variant mapping (bridged @theme utilities only)', () => {
  it('defaults to the text variant', () => {
    const cls = skeletonClass({});
    expect(cls).toContain('h-4 w-full');
    expect(cls).toContain('animate-pulse');
    expect(cls).toContain('bg-surface-muted');
  });

  it('maps block and circle variants', () => {
    expect(skeletonClass({ variant: 'block' })).toContain('h-24 w-full');
    expect(skeletonClass({ variant: 'circle' })).toContain('rounded-full');
  });

  it('appends escape-hatch class last', () => {
    expect(skeletonClass({ class: 'h-6 w-1/2' }).endsWith('h-6 w-1/2')).toBe(true);
  });
});
