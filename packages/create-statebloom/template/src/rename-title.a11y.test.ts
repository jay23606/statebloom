// @vitest-environment happy-dom
// The accessibility test for src/rename-title.ts — the pattern this scaffold recommends for any
// component with interactive behavior: its own `<name>.a11y.test.ts`, driven the way a keyboard user
// drives it, plus an automated axe scan of every state it can be in.
//
// - `@testing-library/user-event` sends real event sequences: `user.tab()` moves focus the way the
//   Tab key does, `user.keyboard('{Enter}')` fires keydown/keypress/keyup on the focused element
//   and performs the browser's default action (activating a button, submitting a form).
//   `button.click()` would skip all of that, which is why the counter's test alone proves nothing
//   about keyboard use.
// - `axe-core` checks the rendered markup for missing names, invalid ARIA and similar rules.
//   happy-dom has no layout engine, so axe reports color contrast as "incomplete" rather than
//   failing it; check contrast in a real browser.
import { within } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { freshTag, mount, registerAutoCleanup } from '@statebloom/testing';
import { teardownAnnouncer } from '@statebloom/view';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineRenameTitle } from './rename-title.js';

registerAutoCleanup();
afterEach(() => {
  teardownAnnouncer();
});

// A tag can be registered only once per document, so each test registers the component under a
// fresh one (`freshTag()` from @statebloom/testing).
function setup() {
  const tag = freshTag();
  defineRenameTitle(tag);
  const { el } = mount(tag);
  return { el, view: within(el), user: userEvent.setup() };
}

async function expectNoAxeViolations(el: Element): Promise<void> {
  const results = await axe.run(el);
  expect(results.violations.map((violation) => violation.id)).toEqual([]);
}

describe('rename-title (keyboard and focus)', () => {
  it('is reached with Tab and opened with Enter, which moves focus into the named field', async () => {
    const { view, user } = setup();

    await user.tab();
    expect(document.activeElement).toBe(view.getByRole('button', { name: 'Rename' }));

    await user.keyboard('{Enter}');
    const field = view.getByRole('textbox', { name: 'Title' });
    expect(document.activeElement).toBe(field);
    expect(field).toHaveProperty('value', 'Write the docs');
  });

  it('saves on Enter, returns focus to Rename, and announces the new title', async () => {
    const { view, user } = setup();
    await user.tab();
    await user.keyboard('{Enter}');

    await user.keyboard('{Control>}a{/Control}Ship the release{Enter}');

    expect(view.getByText('Ship the release')).toBeTruthy();
    expect(document.activeElement).toBe(view.getByRole('button', { name: 'Rename' }));
    // `announce()` writes into the shared polite live region it keeps in the document.
    await vi.waitFor(() =>
      expect(document.querySelector('[aria-live="polite"]')?.textContent?.trim()).toBe(
        'Renamed to Ship the release'
      )
    );
  });

  it('cancels on Escape without saving, and returns focus to Rename', async () => {
    const { view, user } = setup();
    await user.tab();
    await user.keyboard('{Enter}');

    await user.keyboard('{Control>}a{/Control}Discarded{Escape}');

    expect(view.getByText('Write the docs')).toBeTruthy();
    expect(view.queryByRole('textbox')).toBeNull();
    expect(document.activeElement).toBe(view.getByRole('button', { name: 'Rename' }));
  });

  it('reaches Save and Cancel in order with Tab from the field', async () => {
    const { view, user } = setup();
    await user.tab();
    await user.keyboard('{Enter}');

    await user.tab();
    expect(document.activeElement).toBe(view.getByRole('button', { name: 'Save' }));
    await user.tab();
    expect(document.activeElement).toBe(view.getByRole('button', { name: 'Cancel' }));
    await user.keyboard('{Enter}');
    expect(document.activeElement).toBe(view.getByRole('button', { name: 'Rename' }));
  });
});

describe('rename-title (axe)', () => {
  it('has no violations while showing the title', async () => {
    const { el } = setup();
    await expectNoAxeViolations(el);
  });

  it('has no violations while editing', async () => {
    const { el, user } = setup();
    await user.tab();
    await user.keyboard('{Enter}');
    await expectNoAxeViolations(el);
  });

  it('reports a field with no accessible name (the scan is not vacuous)', async () => {
    const field = document.createElement('input');
    document.body.append(field);
    try {
      const results = await axe.run(field);
      expect(results.violations.map((violation) => violation.id)).toContain('label');
    } finally {
      field.remove();
    }
  });
});
