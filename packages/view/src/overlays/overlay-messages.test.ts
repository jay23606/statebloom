/** @vitest-environment jsdom */
// The i18n seams for the overlay shells, like `form-associated-element.messages.test.ts`:
// aria-labels resolve through the built-in English default or a host-configured provider
// (`configureDefaultOverlayMessages`), and `refreshMountedOverlays()` re-renders every mounted
// overlay/toaster. This suite covers the package side; the app-side check that a real element
// re-renders on a live locale change lives in the web app's own overlay/toaster suites.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { OverlayElement } from './overlay-element.js';
import { ToasterElement } from './toaster-element.js';
import { toast } from './toast.js';
import { configureDefaultOverlayMessages, refreshMountedOverlays } from './overlay-messages.js';

beforeAll(() => {
  if (!customElements.get('sb-overlay')) {
    customElements.define('sb-overlay', OverlayElement);
  }
  if (!customElements.get('sb-toaster')) {
    customElements.define('sb-toaster', ToasterElement);
  }
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
  }
  if (!HTMLDialogElement.prototype.close) {
    HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
  }
});

function mountOverlay(): OverlayElement {
  const element = document.createElement('sb-overlay') as OverlayElement;
  document.body.append(element);
  element.configuration = {
    content: document.createElement('div'),
    onClose: vi.fn(),
    title: 'Title',
  };
  return element;
}

function mountToaster(): ToasterElement {
  const element = document.createElement('sb-toaster') as ToasterElement;
  document.body.append(element);
  return element;
}

const closeLabel = (overlay: OverlayElement): string | null =>
  overlay.querySelector('[data-overlay-close]')!.getAttribute('aria-label');
const regionLabel = (toaster: ToasterElement): string | null =>
  toaster.querySelector('[role="region"]')!.getAttribute('aria-label');
const dismissLabel = (toaster: ToasterElement): string | null =>
  toaster.querySelector('[data-testid="toast"] [aria-label]')?.getAttribute('aria-label') ?? null;

afterEach(() => {
  document.body.replaceChildren();
  configureDefaultOverlayMessages(undefined); // restore the built-in English default between tests
});

describe('overlay messages — default + provider', () => {
  it('uses the built-in English defaults when no provider is configured', () => {
    const overlay = mountOverlay();
    const toaster = mountToaster();
    toast.error('boom');

    expect(closeLabel(overlay)).toBe('Close dialog');
    expect(regionLabel(toaster)).toBe('Notifications');
    expect(dismissLabel(toaster)).toBe('Dismiss');
  });

  it('routes aria-labels through a host-configured provider (this is how the app injects i18n)', () => {
    configureDefaultOverlayMessages(() => ({
      closeDialog: 'Cerrar diálogo',
      dismiss: 'Descartar',
      notifications: 'Notificaciones',
    }));
    const overlay = mountOverlay();
    const toaster = mountToaster();
    toast.error('boom');

    expect(closeLabel(overlay)).toBe('Cerrar diálogo');
    expect(regionLabel(toaster)).toBe('Notificaciones');
    expect(dismissLabel(toaster)).toBe('Descartar');
  });

  it('reads the provider fresh on each render, so a provider swap takes effect on the next refresh', () => {
    let locale = 'en';
    configureDefaultOverlayMessages(() => ({
      closeDialog: locale === 'es' ? 'Cerrar diálogo' : 'Close dialog',
      dismiss: 'Dismiss',
      notifications: 'Notifications',
    }));
    const overlay = mountOverlay();
    expect(closeLabel(overlay)).toBe('Close dialog');

    locale = 'es';
    refreshMountedOverlays();
    expect(closeLabel(overlay)).toBe('Cerrar diálogo');
  });
});

describe('refreshMountedOverlays() — locale-change re-render seam', () => {
  it('re-renders every mounted overlay and toaster (the replacement for the per-element subscription)', () => {
    configureDefaultOverlayMessages(() => ({
      closeDialog: 'Close dialog',
      dismiss: 'Dismiss',
      notifications: 'Notifications',
    }));
    const overlay = mountOverlay();
    const toaster = mountToaster();
    expect(closeLabel(overlay)).toBe('Close dialog');
    expect(regionLabel(toaster)).toBe('Notifications');

    configureDefaultOverlayMessages(() => ({
      closeDialog: 'Cerrar diálogo',
      dismiss: 'Descartar',
      notifications: 'Notificaciones',
    }));
    refreshMountedOverlays();

    expect(closeLabel(overlay)).toBe('Cerrar diálogo');
    expect(regionLabel(toaster)).toBe('Notificaciones');
  });

  it('does not re-render (or throw on) an overlay that has been disconnected', () => {
    const overlay = mountOverlay();
    expect(closeLabel(overlay)).toBe('Close dialog');
    overlay.remove(); // disconnectedCallback removes it from the registry

    configureDefaultOverlayMessages(() => ({
      closeDialog: 'Cerrar diálogo',
      dismiss: 'Descartar',
      notifications: 'Notificaciones',
    }));
    expect(() => refreshMountedOverlays()).not.toThrow();
    // A disconnected element keeps its last-rendered DOM: it is not in the mounted registry.
    expect(closeLabel(overlay)).toBe('Close dialog');
  });
});
