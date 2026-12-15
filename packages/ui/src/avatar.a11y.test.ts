/** @vitest-environment jsdom */
import './test-setup.js';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AvatarElement, type AvatarConfiguration } from './avatar.js';

beforeAll(() => {
  if (!customElements.get('sb-avatar')) {
    customElements.define('sb-avatar', AvatarElement);
  }
});

afterEach(() => {
  document.body.replaceChildren();
});

function mount(config: AvatarConfiguration): AvatarElement {
  const el = document.createElement('sb-avatar') as AvatarElement;
  document.body.append(el);
  el.configuration = config;
  return el;
}

describe('AvatarElement a11y', () => {
  it('renders an <img> with meaningful alt when src and alt are provided', () => {
    const el = mount({
      src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      alt: 'John Doe',
    });
    const img = el.querySelector('img');
    expect(img).not.toBeNull();
    expect(img?.getAttribute('alt')).toBe('John Doe');
    expect(img).toHaveAttribute('src');
  });

  it('renders an <img> with empty alt="" when src is provided but alt is empty', () => {
    const el = mount({
      src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      alt: '',
    });
    const img = el.querySelector('img');
    expect(img).not.toBeNull();
    expect(img?.getAttribute('alt')).toBe('');
  });

  it('renders an <img> with empty alt="" when src is provided but alt is not specified', () => {
    const el = mount({
      src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    });
    const img = el.querySelector('img');
    expect(img).not.toBeNull();
    expect(img?.getAttribute('alt')).toBe('');
  });

  it('wraps the <img> in a sized, rounded, clipping container (image variant is a sized circle)', () => {
    const el = mount({
      src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      alt: 'John Doe',
      size: 'lg',
    });
    const img = el.querySelector('img');
    expect(img).not.toBeNull();
    const container = img?.parentElement;
    expect(container?.className).toContain('h-12');
    expect(container?.className).toContain('w-12');
    expect(container?.className).toContain('rounded-full');
    expect(container?.className).toContain('overflow-hidden');
  });

  it('renders initials fallback with role=img and aria-label when no src but alt is meaningful', () => {
    const el = mount({ initials: 'JP', alt: 'John Pease' });
    const img = el.querySelector('img');
    const container = el.querySelector('[role="img"]');
    expect(img).toBeNull();
    expect(container).not.toBeNull();
    expect(container).toHaveAttribute('aria-label', 'John Pease');
    const initialsSpan = container?.querySelector('[aria-hidden="true"]');
    expect(initialsSpan?.textContent).toBe('JP');
  });

  it('renders initials fallback decoratively (aria-hidden) when no src and no alt', () => {
    const el = mount({ initials: 'JP' });
    const img = el.querySelector('img');
    const fallback = el.querySelector('[aria-hidden="true"]');
    expect(img).toBeNull();
    expect(fallback).not.toBeNull();
    expect(fallback?.textContent?.trim()).toBe('JP');
  });

  it('renders User icon fallback with role=img and aria-label when no src, no initials, but alt is meaningful', () => {
    const el = mount({ alt: 'John Pease' });
    const img = el.querySelector('img');
    const container = el.querySelector('[role="img"]');
    const initialsSpan = container?.querySelector('span');
    const iconSvg = container?.querySelector('svg');
    expect(img).toBeNull();
    expect(container).not.toBeNull();
    expect(container).toHaveAttribute('aria-label', 'John Pease');
    expect(initialsSpan).toBeNull(); // No initials span when no initials provided
    expect(iconSvg).not.toBeNull(); // Icon SVG should be present
  });

  it('renders User icon fallback decoratively when no src, no initials, no alt', () => {
    const el = mount({});
    const img = el.querySelector('img');
    const fallback = el.querySelector('[aria-hidden="true"]');
    expect(img).toBeNull();
    expect(fallback).not.toBeNull();
  });

  it('shows fallback (initials) when image fails to load', () => {
    const el = mount({
      src: 'https://example.com/nonexistent.png',
      initials: 'JP',
      alt: 'John Pease',
    });
    let img = el.querySelector<HTMLImageElement>('img');
    expect(img).not.toBeNull();

    img!.dispatchEvent(new Event('error'));

    // After the error, the image is gone and the fallback shows
    img = el.querySelector('img');
    const container = el.querySelector('[role="img"]');
    expect(img).toBeNull();
    expect(container).not.toBeNull();
    expect(container?.textContent).toContain('JP');
  });

  it('resets image-failed state when configuration changes', () => {
    const el = mount({ src: 'https://example.com/nonexistent.png', initials: 'JP' });
    const img = el.querySelector<HTMLImageElement>('img');
    img!.dispatchEvent(new Event('error'));

    // Reconfigure with a new image src
    el.configuration = {
      src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      initials: 'JP',
    };

    const newImg = el.querySelector('img');
    expect(newImg).not.toBeNull();
  });

  it('applies size classes to the container', () => {
    const el = mount({ size: 'lg' });
    const container = el.querySelector('[aria-hidden="true"]');
    expect(container?.className).toContain('h-12');
    expect(container?.className).toContain('w-12');
  });

  it('defaults to md size when not specified', () => {
    const el = mount({});
    const container = el.querySelector('[aria-hidden="true"]');
    expect(container?.className).toContain('h-10');
    expect(container?.className).toContain('w-10');
  });

  it('applies sm size classes when size=sm', () => {
    const el = mount({ size: 'sm' });
    const container = el.querySelector('[aria-hidden="true"]');
    expect(container?.className).toContain('h-8');
    expect(container?.className).toContain('w-8');
  });

  it('merges custom class via override contract', () => {
    const el = mount({ class: 'custom-class' });
    const container = el.querySelector('[aria-hidden="true"]');
    expect(container?.className).toContain('custom-class');
  });

  it('renders with data-testid when provided', () => {
    const el = mount({ testId: 'avatar-test' });
    expect(el).toHaveAttribute('data-testid', 'avatar-test');
  });
});

describe('AvatarElement image failure memo', () => {
  const cfg = { alt: 'Jo', initials: 'JP', src: 'https://example.invalid/broken.png' };

  it('re-applying a config with the same failed src creates zero <img> elements', () => {
    const el = mount(cfg);
    el.querySelector('img')!.dispatchEvent(new Event('error'));
    expect(el.querySelector('img')).toBeNull();
    for (let i = 0; i < 3; i += 1) {
      el.configuration = { ...cfg };
      expect(el.querySelector('img')).toBeNull();
    }
  });

  it('a different src still retries once', () => {
    const el = mount(cfg);
    el.querySelector('img')!.dispatchEvent(new Event('error'));
    el.configuration = { ...cfg, src: 'https://example.invalid/other.png' };
    const img = el.querySelector('img');
    expect(img).not.toBeNull();
    img!.dispatchEvent(new Event('error'));
    expect(el.querySelector('img')).toBeNull();
  });

  it('the <img> loads lazily and decodes asynchronously', () => {
    const el = mount(cfg);
    const img = el.querySelector('img')!;
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(img.getAttribute('decoding')).toBe('async');
  });
});
