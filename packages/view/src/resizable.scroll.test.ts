// A pane that scrolls is reachable by keyboard while its content does not fit (WCAG 2.1.1). The
// fixture sizes are fixed boxes, so the result does not depend on a font.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { defineResizable, type ResizableElement } from './resizable.js';

beforeAll(() => defineResizable());
afterEach(() => document.body.replaceChildren());

const box = (width: number): string => `<div style="width:${String(width)}px;height:20px"></div>`;

/** A 400px-wide split at 30%, so the primary pane is 120px wide. */
function mount(primary: string, attributes = ''): { host: ResizableElement; pane: HTMLElement } {
  document.body.innerHTML = `<sb-resizable aria-label="Panes" value="30" style="width:400px;height:100px">
    <div data-resizable-pane style="overflow:auto;min-width:0" ${attributes}>${primary}</div>
    <div data-resizable-handle></div>
    <div data-resizable-pane style="overflow:auto;min-width:0">${box(20)}</div>
  </sb-resizable>`;
  const host = document.querySelector<ResizableElement>('sb-resizable')!;
  return { host, pane: host.querySelector<HTMLElement>('[data-resizable-pane]')! };
}

const stop = (pane: HTMLElement): (string | null)[] => [
  pane.getAttribute('tabindex'),
  pane.getAttribute('role'),
];

/** The element decides in a `ResizeObserver` callback, which runs before the second frame. */
const settled = (): Promise<void> =>
  new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));

describe('resizable pane that scrolls', () => {
  it('is a Tab stop only while its content does not fit', async () => {
    const { host, pane } = mount(box(200));
    await expect.poll(() => stop(pane)).toEqual(['0', 'group']);
    const secondary = host.querySelectorAll<HTMLElement>('[data-resizable-pane]')[1]!;
    expect(stop(secondary)).toEqual([null, null]);

    host.value = 70;
    await expect.poll(() => stop(pane)).toEqual([null, null]);
    host.value = 30;
    await expect.poll(() => stop(pane)).toEqual(['0', 'group']);
    host.remove();
    expect(stop(pane)).toEqual([null, null]);
  });

  it('follows content that is added, grows or is removed', async () => {
    const { pane } = mount(box(20));
    await settled();
    expect(stop(pane)).toEqual([null, null]);

    pane.insertAdjacentHTML('beforeend', box(30));
    const added = pane.lastElementChild as HTMLElement;
    await settled();
    expect(stop(pane)).toEqual([null, null]);
    added.style.height = '500px';
    await expect.poll(() => stop(pane)).toEqual(['0', 'group']);
    added.remove();
    await expect.poll(() => stop(pane)).toEqual([null, null]);
  });

  it('keeps its stop while focused, and an authored tabindex and role', async () => {
    const { host, pane } = mount(box(200));
    await expect.poll(() => stop(pane)).toEqual(['0', 'group']);
    pane.focus();
    host.value = 70;
    await settled();
    expect(document.activeElement).toBe(pane);

    const authored = mount(box(200), 'tabindex="-1" role="region" aria-label="Files"').pane;
    await settled();
    expect(stop(authored)).toEqual(['-1', 'region']);
  });
});
