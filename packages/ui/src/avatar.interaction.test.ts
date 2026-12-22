// The avatar's image fallback, driven by the engine's own image loading.
import './test-setup.js';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { defineAvatar, type AvatarElement } from './avatar.js';

beforeAll(() => defineAvatar());
afterEach(() => document.body.replaceChildren());

function mount(src: string): AvatarElement {
  const element = document.createElement('sb-avatar') as AvatarElement;
  element.configuration = { alt: 'Maya Okafor', initials: 'MO', src };
  document.body.append(element);
  return element;
}

describe('avatar with a real image load', () => {
  it('replaces an image that fails to load with the named initials', async () => {
    const element = mount('data:image/png;base64,AAAA');
    await vi.waitFor(() => expect(element.querySelector('img')).toBeNull());
    expect(element.querySelector('[role="img"]')!.getAttribute('aria-label')).toBe('Maya Okafor');
    expect(element.textContent).toContain('MO');
  });

  it('keeps an image that loads', async () => {
    const element = mount(
      'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
    );
    const image = element.querySelector('img')!;
    await vi.waitFor(() => expect(image.naturalWidth).toBe(1));
    expect(element.querySelector('img')).toBe(image);
  });
});
