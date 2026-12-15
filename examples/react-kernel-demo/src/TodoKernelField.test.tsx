// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { render, within } from '@testing-library/react';
import { KERNEL_TODO_TAG } from './kernel-todo.js';
import { TodoKernelField } from './TodoKernelField.js';

describe('TodoKernelField (React host embedding the kernel-backed element)', () => {
  it('renders the embedded sb-kernel-todo element in the React tree', () => {
    const { container } = render(<TodoKernelField />);
    expect(container.querySelector(KERNEL_TODO_TAG)).not.toBeNull();
  });

  it('the done checkbox is labeled with its purpose and its live state', () => {
    const { container } = render(<TodoKernelField />);
    const el = container.querySelector(KERNEL_TODO_TAG) as HTMLElement;
    const checkbox = within(el).getByLabelText(/Mark done/) as HTMLInputElement;
    expect(checkbox.closest('label')?.textContent?.replaceAll(/\s+/g, ' ')).toContain(
      'currently not done'
    );
    checkbox.click(); // optimistic edit { done: true }
    expect(checkbox.closest('label')?.textContent?.replaceAll(/\s+/g, ' ')).toContain(
      'currently done'
    );
  });

  it('an optimistic write is user-visible in the embedded element', () => {
    const { container } = render(<TodoKernelField />);
    const el = container.querySelector(KERNEL_TODO_TAG) as HTMLElement;
    const checkbox = within(el).getByTestId('todo-done') as HTMLInputElement;
    expect(checkbox.checked).toBe(false);
    checkbox.click(); // optimistic edit { done: true }
    expect((within(el).getByTestId('todo-done') as HTMLInputElement).checked).toBe(true);
  });

  it('a forced reject surfaces a visible notice with no silent revert', () => {
    const { container } = render(<TodoKernelField />);
    const el = container.querySelector(KERNEL_TODO_TAG) as HTMLElement;
    (within(el).getByTestId('todo-done') as HTMLInputElement).click(); // optimistic
    within(el).getByTestId('reject').click(); // force reject
    expect(within(el).queryByTestId('reject-notice')).not.toBeNull();
    expect((within(el).getByTestId('todo-done') as HTMLInputElement).checked).toBe(false); // reverted
  });

  it('stepping time-travel shows the historical projection', () => {
    const { container } = render(<TodoKernelField />);
    const el = container.querySelector(KERNEL_TODO_TAG) as HTMLElement;
    (within(el).getByTestId('todo-done') as HTMLInputElement).click(); // live done=true, adds step 1
    expect(within(el).getByTestId('todo-done-view').textContent?.trim()).toBe('done');
    const slider = within(el).getByTestId('time-travel') as HTMLInputElement;
    slider.value = '0';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    // Step 0 is the base, before the optimistic toggle.
    expect(within(el).getByTestId('todo-done-view').textContent?.trim()).toBe('not done');
  });
});
