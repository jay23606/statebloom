/** @vitest-environment jsdom */
// a11y coverage for the generic Spinner primitive. A spinner's whole a11y contract is the
// `role="status"` live-region announcement plus an accessible name; this asserts both are always
// present.
import { afterEach, describe, expect, it } from 'vitest';
import { render } from '@statebloom/view';
import { spinner, spinnerClass } from './spinner.js';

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

describe('spinner — semantics', () => {
  it('renders role="status" with a default accessible name', () => {
    const el = mount(spinner());
    expect(el.getAttribute('role')).toBe('status');
    expect(el.getAttribute('aria-label')).toBe('Loading');
  });

  it('accepts a caller-supplied (i18n-ready) label', () => {
    const el = mount(spinner({ label: 'Loading portfolios...' }));
    expect(el.getAttribute('aria-label')).toBe('Loading portfolios...');
  });

  it('applies data-testid passthrough, and omits it when absent', () => {
    expect(mount(spinner({ testId: 'project.spinner' })).getAttribute('data-testid')).toBe(
      'project.spinner'
    );
    expect(mount(spinner()).hasAttribute('data-testid')).toBe(false);
  });
});

describe('spinnerClass — size mapping (bridged @theme utilities only)', () => {
  it('defaults to the md (32px) size', () => {
    const cls = spinnerClass({});
    expect(cls).toContain('h-8 w-8');
    expect(cls).toContain('animate-spin');
    expect(cls).toContain('border-accent-strong');
  });

  it('maps each size to its dimensions', () => {
    expect(spinnerClass({ size: 'sm' })).toContain('h-4 w-4');
    expect(spinnerClass({ size: 'lg' })).toContain('h-12 w-12');
  });

  it('appends escape-hatch class last', () => {
    expect(spinnerClass({ class: 'mx-auto mb-4' }).endsWith('mx-auto mb-4')).toBe(true);
  });
});
