/** @vitest-environment jsdom */
// a11y coverage for the generic EmptyState primitive. Contract: the title renders as a real heading
// (h3 by default), optional description/action compose in, and the two `size`s produce two shapes
// (icon+heading+body vs one compact line).
import { afterEach, describe, expect, it } from 'vitest';
import { html, render } from '@statebloom/view';
import { emptyState, emptyStateClass } from './emptyState.js';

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

describe('emptyState — semantics', () => {
  it('renders the title as a heading', () => {
    const el = mount(emptyState({ title: 'No portfolios' }));
    expect(el.querySelector('h3')?.textContent).toBe('No portfolios');
  });

  it('renders an optional description and icon', () => {
    const el = mount(
      emptyState({
        icon: html`<svg data-testid="stub-icon"></svg>`,
        title: 'No members found',
        description: 'Invite teammates to collaborate.',
      })
    );
    expect(el.querySelector('p')?.textContent).toBe('Invite teammates to collaborate.');
    expect(el.querySelector('[data-testid="stub-icon"]')).not.toBeNull();
  });

  it('omits description/icon/action when absent', () => {
    const el = mount(emptyState({ title: 'No crews' }));
    expect(el.querySelector('p')).toBeNull();
    expect(el.querySelector('svg')).toBeNull();
  });

  it('renders a trailing action', () => {
    const el = mount(
      emptyState({ title: 'No results', action: html`<button data-testid="clear">Clear</button>` })
    );
    expect(el.querySelector('[data-testid="clear"]')).not.toBeNull();
  });

  it('renders the sm title upright, not italic', () => {
    const el = mount(emptyState({ title: 'No crews', size: 'sm' }));
    const titleClass = el.querySelector('h3')?.className ?? '';
    expect(titleClass).not.toContain('italic');
    expect(titleClass).toContain('text-text-muted');
  });

  // The container stays `text-center` (title and action want it), but center-set text reads badly
  // past a short label. The description is bounded to a readable ~60ch measure and overrides the
  // inherited center alignment, so the block is centered (via the container's `items-center`)
  // without its text being center-set across that whole width. Asserted on the rendered `<p>`'s
  // className, in the style the `emptyStateClass` describe block below uses (not a screenshot).
  it('bounds the description to a readable measure and left-aligns it, at lg', () => {
    const el = mount(
      emptyState({
        title: 'No signals',
        // A real app string (capacity.empty.body, i18n/en/ui.json): 163 chars / 22 words.
        description:
          'Coordination pressure is derived from task assignments across disciplines. Ensure ' +
          'members are assigned to relevant disciplines to see system movement signals here.',
      })
    );
    const descriptionClass = el.querySelector('p')?.className ?? '';
    expect(descriptionClass).toContain('max-w-[60ch]');
    expect(descriptionClass).toContain('text-start');
  });

  // AC-4: `size: 'sm'` also renders a description (the template renders `description` outside any
  // size conditional, and app callers pass one at `sm`), so it is asserted separately rather than
  // letting the `lg` case above stand in for it.
  it('bounds the description to a readable measure and left-aligns it, at sm too', () => {
    const el = mount(
      emptyState({
        title: 'No tasks match the current filters',
        size: 'sm',
        description: "Adjust or clear the filters to see more of this project's tasks.",
      })
    );
    const descriptionClass = el.querySelector('p')?.className ?? '';
    expect(descriptionClass).toContain('max-w-[60ch]');
    expect(descriptionClass).toContain('text-start');
  });

  it('applies data-testid passthrough, and omits it when absent', () => {
    expect(
      mount(emptyState({ title: 'x', testId: 'member.empty' })).getAttribute('data-testid')
    ).toBe('member.empty');
    expect(mount(emptyState({ title: 'x' })).hasAttribute('data-testid')).toBe(false);
  });
});

describe('emptyStateClass — size mapping (bridged @theme utilities only)', () => {
  it('defaults to the lg (icon+heading+body) padding', () => {
    expect(emptyStateClass({ title: 'x' })).toContain('p-12');
  });

  it('maps sm to compact padding', () => {
    expect(emptyStateClass({ title: 'x', size: 'sm' })).toContain('p-6');
  });

  it('appends escape-hatch class last', () => {
    expect(emptyStateClass({ title: 'x', class: 'mt-4' }).endsWith('mt-4')).toBe(true);
  });
});

// The heading rank follows the caller's outline instead of a fixed `<h3>`.
describe('emptyState — heading level', () => {
  it('renders the title at the requested heading level, h3 by default', () => {
    expect(mount(emptyState({ title: 'Default' })).querySelector('h3')?.textContent).toBe(
      'Default'
    );
    const el = mount(emptyState({ headingLevel: 2, title: 'No portfolios' }));
    expect(el.querySelector('h2')?.textContent).toBe('No portfolios');
    expect(el.querySelector('h3')).toBeNull();
  });
});
