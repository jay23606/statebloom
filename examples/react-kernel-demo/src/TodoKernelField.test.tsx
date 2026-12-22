// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { render, waitFor, within } from '@testing-library/react';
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

  it('a forced reject is listed in the words of the app, without the audit label', () => {
    const { container } = render(<TodoKernelField />);
    const el = container.querySelector(KERNEL_TODO_TAG) as HTMLElement;
    (within(el).getByTestId('todo-done') as HTMLInputElement).click(); // optimistic
    within(el).getByTestId('reject').click(); // force reject
    const notice = within(el).getByTestId('reject-notice');
    expect(notice.textContent).toContain('Marking "Write the docs" as done was not saved.');
    expect(notice.textContent).not.toContain('local.update');
    expect((within(el).getByTestId('todo-done') as HTMLInputElement).checked).toBe(false); // reverted
  });

  it('Retry writes the refused change again, so nothing the user did is lost', async () => {
    const { container } = render(<TodoKernelField />);
    const el = container.querySelector(KERNEL_TODO_TAG) as HTMLElement;
    (within(el).getByTestId('todo-done') as HTMLInputElement).click();
    within(el).getByTestId('reject').click();
    within(within(el).getByTestId('reject-notice')).getByRole('button', { name: 'Retry' }).click();
    await waitFor(() =>
      expect(within(el).getByTestId('reject-notice').querySelector('li')).toBeNull()
    );
    // The change is pending again and the server can be asked once more.
    expect((within(el).getByTestId('todo-done') as HTMLInputElement).checked).toBe(true);
    expect(within(el).getByTestId('sync-status').textContent?.trim()).toBe('Saving 1 change.');
    within(el).getByTestId('confirm').click();
    expect((within(el).getByTestId('todo-done') as HTMLInputElement).checked).toBe(true);
    expect(within(el).getByTestId('sync-status').textContent?.trim()).toBe('');
  });

  it('Discard drops the refused change and returns focus to the checkbox', async () => {
    const { container } = render(<TodoKernelField />);
    const el = container.querySelector(KERNEL_TODO_TAG) as HTMLElement;
    const checkbox = within(el).getByTestId('todo-done') as HTMLInputElement;
    checkbox.click();
    within(el).getByTestId('reject').click();
    const discard = within(within(el).getByTestId('reject-notice')).getByRole('button', {
      name: 'Discard',
    });
    discard.focus();
    discard.click();
    await waitFor(() => expect(document.activeElement).toBe(checkbox));
    expect(within(el).getByTestId('reject-notice').querySelector('li')).toBeNull();
    expect(checkbox.checked).toBe(false);
  });

  it('a double edit is confirmed oldest first and ends with no pending writes', () => {
    const { container } = render(<TodoKernelField />);
    const el = container.querySelector(KERNEL_TODO_TAG) as HTMLElement;
    const checkbox = within(el).getByTestId('todo-done') as HTMLInputElement;
    checkbox.click(); // done: true
    checkbox.click(); // done: false, a second write while the first is pending
    const confirm = within(el).getByTestId('confirm') as HTMLButtonElement;
    confirm.click();
    confirm.click();
    expect(within(el).getByTestId('sync-status').textContent?.trim()).toBe('');
    expect(confirm.disabled).toBe(true);
    expect(checkbox.checked).toBe(false);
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
