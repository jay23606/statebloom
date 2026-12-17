/** @vitest-environment jsdom */
// a11y coverage for the generic Spinner primitive. A spinner's whole a11y contract is a
// `role="status"` live region whose content is its label: a live region announces content, not an
// `aria-label` on an empty node, so the label is hidden text inside the node (#49).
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
  it('renders role="status" holding the default label as visually hidden text', () => {
    const el = mount(spinner());
    expect(el.getAttribute('role')).toBe('status');
    expect(el.textContent?.trim()).toBe('Loading');
    const text = el.querySelector('span');
    expect(text?.className).toContain('sr-only');
    // The name lives in the content, so there is no second, competing `aria-label`.
    expect(el.hasAttribute('aria-label')).toBe(false);
  });

  it('accepts a caller-supplied (i18n-ready) label', () => {
    const el = mount(spinner({ label: 'Loading portfolios...' }));
    expect(el.textContent?.trim()).toBe('Loading portfolios...');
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
