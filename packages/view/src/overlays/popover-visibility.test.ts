/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { listenOutsidePointer } from './popover-visibility.js';

describe('listenOutsidePointer', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  function setup(): { inside: HTMLElement; outside: HTMLElement } {
    const inside = document.createElement('div');
    inside.append(document.createElement('span'));
    const outside = document.createElement('div');
    document.body.append(inside, outside);
    return { inside, outside };
  }

  it('calls onOutside for an outside target and not for an inside one', () => {
    const { inside, outside } = setup();
    const onOutside = vi.fn();
    const dispose = listenOutsidePointer((t) => inside.contains(t), onOutside);

    inside.firstElementChild?.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(onOutside).not.toHaveBeenCalled();

    outside.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(onOutside).toHaveBeenCalledTimes(1);
    dispose();
  });

  it('listens in the capture phase by default, so a target stopping propagation still dismisses', () => {
    const { inside, outside } = setup();
    outside.addEventListener('pointerdown', (e) => e.stopPropagation());
    const onOutside = vi.fn();
    const dispose = listenOutsidePointer((t) => inside.contains(t), onOutside);

    outside.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(onOutside).toHaveBeenCalledTimes(1);
    dispose();
  });

  it('listens in the bubble phase with capture: false, on the configured event', () => {
    const { inside, outside } = setup();
    const stopper = (e: Event): void => e.stopPropagation();
    const onOutside = vi.fn();
    const dispose = listenOutsidePointer((t) => inside.contains(t), onOutside, {
      capture: false,
      event: 'mousedown',
    });

    outside.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(onOutside).not.toHaveBeenCalled();

    outside.addEventListener('mousedown', stopper);
    outside.dispatchEvent(new Event('mousedown', { bubbles: true }));
    expect(onOutside).not.toHaveBeenCalled();

    outside.removeEventListener('mousedown', stopper);
    outside.dispatchEvent(new Event('mousedown', { bubbles: true }));
    expect(onOutside).toHaveBeenCalledTimes(1);
    dispose();
  });

  it('stops listening once disposed', () => {
    const { inside, outside } = setup();
    const onOutside = vi.fn();
    const dispose = listenOutsidePointer((t) => inside.contains(t), onOutside);
    dispose();

    outside.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(onOutside).not.toHaveBeenCalled();
  });
});
