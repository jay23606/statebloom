/** @vitest-environment jsdom */
// installDomShims() coverage. Run under jsdom deliberately — not this package's default
// happy-dom — because jsdom is the environment that genuinely lacks all three polyfills (verified:
// happy-dom already implements ResizeObserver/isContentEditable/<dialog> natively, so testing there
// would only exercise each shim's "already provided, skip" guard branch, never its actual polyfill
// logic). This mirrors devtools' own precedent of overriding `@vitest-environment` per file.
import { beforeEach, describe, expect, it } from 'vitest';
import { installDomShims } from './setup.js';

describe('installDomShims', () => {
  beforeEach(() => {
    installDomShims();
  });

  it('installs a no-op ResizeObserver stub', () => {
    expect(typeof globalThis.ResizeObserver).toBe('function');
    const ro = new ResizeObserver(() => {});
    expect(() => ro.observe(document.body)).not.toThrow();
    expect(() => ro.unobserve(document.body)).not.toThrow();
    expect(() => ro.disconnect()).not.toThrow();
  });

  it('derives isContentEditable from the contenteditable attribute', () => {
    const el = document.createElement('div');
    expect(el.isContentEditable).toBe(false);

    el.setAttribute('contenteditable', 'true');
    expect(el.isContentEditable).toBe(true);

    el.setAttribute('contenteditable', ''); // bare presence — HTML boolean-attribute convention
    expect(el.isContentEditable).toBe(true);

    el.setAttribute('contenteditable', 'false');
    expect(el.isContentEditable).toBe(false);

    el.removeAttribute('contenteditable');
    expect(el.isContentEditable).toBe(false);
  });

  it('polyfills HTMLDialogElement showModal()/close() via the open attribute', () => {
    const dialog = document.createElement('dialog');
    document.body.append(dialog);

    dialog.showModal();
    expect(dialog.hasAttribute('open')).toBe(true);

    dialog.close();
    expect(dialog.hasAttribute('open')).toBe(false);
  });

  it('close() dispatches a close event, mirroring the real <dialog> contract', () => {
    const dialog = document.createElement('dialog');
    document.body.append(dialog);
    dialog.showModal();

    let closed = false;
    dialog.addEventListener('close', () => {
      closed = true;
    });
    dialog.close();
    expect(closed).toBe(true);
  });

  it('is idempotent — a second call does not replace an already-installed shim', () => {
    const firstResizeObserver = globalThis.ResizeObserver;
    // Compare the descriptor's own `get` function identity, not the descriptor object itself —
    // `Object.getOwnPropertyDescriptor` allocates a fresh plain object on every call, so comparing
    // the objects with `toBe` would fail even when the underlying accessor is untouched.
    const firstGetter = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      'isContentEditable'
    )?.get;
    const firstShowModal = HTMLDialogElement.prototype.showModal;

    installDomShims(); // second call — every branch should hit its "already provided" guard

    expect(globalThis.ResizeObserver).toBe(firstResizeObserver);
    expect(Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'isContentEditable')?.get).toBe(
      firstGetter
    );
    expect(HTMLDialogElement.prototype.showModal).toBe(firstShowModal);
  });
});

describe('installDomShims — browser parity', () => {
  it('isContentEditable honours plaintext-only and case-insensitive values', () => {
    const plain = document.createElement('div');
    plain.setAttribute('contenteditable', 'plaintext-only');
    const upper = document.createElement('div');
    upper.setAttribute('contenteditable', 'TRUE');
    const falsy = document.createElement('div');
    falsy.setAttribute('contenteditable', 'False');
    expect(plain.isContentEditable).toBe(true);
    expect(upper.isContentEditable).toBe(true);
    expect(falsy.isContentEditable).toBe(false);
  });

  it('dialog.close() on a closed dialog fires no close event', () => {
    const dialog = document.createElement('dialog');
    let closes = 0;
    dialog.addEventListener('close', () => closes++);
    dialog.close();
    expect(closes).toBe(0);
    dialog.showModal();
    dialog.close();
    expect(closes).toBe(1);
  });
});
