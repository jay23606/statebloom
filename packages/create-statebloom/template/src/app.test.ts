// @vitest-environment happy-dom
// `<sb-todo-view>` from src/app.ts renders the store from src/todo-store.ts: its template reads the
// store's `title` and `done` computeds. todo-store.test.ts checks that those re-run on each write.
import { mount, registerAutoCleanup } from '@statebloom/testing';
import { describe, expect, it } from 'vitest';
// Importing the module registers the elements app.ts defines and imports.
import './app.js';

registerAutoCleanup();

describe('app', () => {
  it('renders the todo store through <sb-todo-view>', () => {
    const { el } = mount('sb-todo-view');
    expect(el.textContent?.replaceAll(/\s+/g, ' ').trim()).toBe('Write the docs — done');
  });
});
