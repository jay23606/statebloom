/** @vitest-environment jsdom */
// The i18n seams: `messages()` (English default, or a host-configured provider via
// `configureDefaultFormMessages`) and `refreshMountedForms()` (re-render every mounted form). This
// suite covers the package side of those seams; the app-side check that a real subclass re-renders on
// a live locale change lives in the web app's `FormAssociatedElement.a11y.test.ts`.
import { afterEach, describe, expect, it } from 'vitest';
import { html } from 'lit-html';
import {
  configureDefaultFormMessages,
  defineFormElement,
  FormAssociatedElement,
  refreshMountedForms,
  type FormSchemaResult,
} from './form-associated-element.js';

// A probe with one always-invalid field, so a submit drives `messages().invalid(...)` into the alert,
// and a template that reads a module-level label so `refreshMountedForms()` has an observable effect.
let externalLabel = 'initial';

interface ProbeConfig {
  onSave?: () => Promise<void> | void;
}

class MessagesProbeFormElement extends FormAssociatedElement<
  ProbeConfig,
  { x: string },
  { x: string }
> {
  protected commitValue(): void {}
  protected createDraft(): { x: string } {
    return { x: '' };
  }
  protected fieldLabel(): string {
    return 'Widget';
  }
  protected parseDraft(): FormSchemaResult<{ x: string }> {
    return { error: { issues: [{ message: 'bad', path: ['x'] }] }, success: false };
  }
  protected template() {
    return html`
      <form @submit=${this.handleSubmit}>
        ${this.validationSummary()}
        <span class="external">${externalLabel}</span>
        <button type="submit">Save</button>
      </form>
    `;
  }
}
defineFormElement('sb-messages-probe-form', MessagesProbeFormElement);

function mountProbe(): MessagesProbeFormElement {
  const element = document.createElement('sb-messages-probe-form') as MessagesProbeFormElement;
  document.body.append(element);
  element.configuration = {};
  return element;
}

function alertText(element: HTMLElement): string {
  return element.querySelector('[role="alert"]')?.textContent?.trim() ?? '';
}

afterEach(() => {
  document.body.replaceChildren();
  configureDefaultFormMessages(undefined); // restore the built-in English default between tests
  externalLabel = 'initial';
});

describe('FormAssociatedElement.messages() — default + provider', () => {
  it('uses the built-in English default when no provider is configured', () => {
    const element = mountProbe();

    element
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

    // Single invalid field ⇒ the summary is that field's `invalid(...)` message.
    expect(alertText(element)).toBe('Widget is not valid.');
  });

  it('routes through a host-configured provider (this is how the app injects i18n)', () => {
    configureDefaultFormMessages(() => ({
      invalid: (field) => `¡${field} no es válido!`,
      saveFailed: 'no se guardó',
      validationSummary: 'revisar',
    }));
    const element = mountProbe();

    element
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

    expect(alertText(element)).toBe('¡Widget no es válido!');
  });

  it('reads the provider fresh on each validation, so a provider swap takes effect immediately', () => {
    let locale = 'en';
    configureDefaultFormMessages(() => ({
      invalid: (field) => (locale === 'es' ? `${field} inválido` : `${field} is not valid.`),
      saveFailed: 'x',
      validationSummary: 'y',
    }));
    const element = mountProbe();
    const form = (): HTMLFormElement => element.querySelector('form')!;

    form().dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(alertText(element)).toBe('Widget is not valid.');

    locale = 'es';
    form().dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(alertText(element)).toBe('Widget inválido');
  });
});

describe('refreshMountedForms() — locale-change re-render seam', () => {
  it('re-renders every mounted form (the replacement for the per-element languageChanged subscription)', () => {
    const first = mountProbe();
    const second = mountProbe();
    expect(first.querySelector('.external')!.textContent).toBe('initial');
    expect(second.querySelector('.external')!.textContent).toBe('initial');

    externalLabel = 'switched';
    refreshMountedForms();

    expect(first.querySelector('.external')!.textContent).toBe('switched');
    expect(second.querySelector('.external')!.textContent).toBe('switched');
  });

  it('does not re-render (or throw on) a form that has been disconnected', () => {
    const element = mountProbe();
    expect(element.querySelector('.external')!.textContent).toBe('initial');
    element.remove(); // disconnectedCallback removes it from the registry

    externalLabel = 'switched';
    expect(() => refreshMountedForms()).not.toThrow();
    // A disconnected element keeps its last-rendered DOM: it is not in the mounted registry.
    expect(element.querySelector('.external')!.textContent).toBe('initial');
  });
});
