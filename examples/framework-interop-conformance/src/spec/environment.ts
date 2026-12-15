// The `ConformanceEnvironment` both legs share: container creation plus console capture.
//
// Scenario 9 requires "no host/framework console warnings [or] uncaught errors", and the runner
// asserts an empty recording after every case, so a warning raised anywhere in the matrix fails at
// the point it was raised.
import type { ConformanceEnvironment } from './conformance-spec.js';

type ConsoleMethod = 'error' | 'warn';

export interface RecordingEnvironment extends ConformanceEnvironment {
  /** Detach the console patches and remove every container this environment created. */
  dispose(): void;
}

export function createRecordingEnvironment(
  options: { readonly pressEnter?: () => Promise<void>; readonly realBrowser?: boolean } = {}
): RecordingEnvironment {
  const messages: string[] = [];
  const containers: HTMLElement[] = [];
  const originals: Partial<Record<ConsoleMethod, (...args: unknown[]) => void>> = {};

  for (const method of ['error', 'warn'] satisfies ConsoleMethod[]) {
    const original = console[method].bind(console);
    originals[method] = original;
    console[method] = (...args: unknown[]): void => {
      messages.push(`${method}: ${args.map(stringify).join(' ')}`);
      original(...args);
    };
  }

  const onError = (event: ErrorEvent): void => {
    messages.push(`uncaught: ${event.message}`);
  };
  const onRejection = (event: PromiseRejectionEvent): void => {
    messages.push(`unhandled rejection: ${stringify(event.reason)}`);
  };
  globalThis.addEventListener('error', onError);
  globalThis.addEventListener('unhandledrejection', onRejection);

  const environment: RecordingEnvironment = {
    consoleMessages: () => messages,
    createContainer() {
      const container = document.createElement('div');
      document.body.append(container);
      containers.push(container);
      return container;
    },
    dispose() {
      for (const [method, original] of Object.entries(originals)) {
        Reflect.set(console, method, original);
      }
      globalThis.removeEventListener('error', onError);
      globalThis.removeEventListener('unhandledrejection', onRejection);
      for (const container of containers) container.remove();
      containers.length = 0;
    },
    realBrowser: options.realBrowser === true,
    resetConsole() {
      messages.length = 0;
    },
  };

  if (options.pressEnter !== undefined) {
    return { ...environment, pressEnter: options.pressEnter };
  }
  return environment;
}

function stringify(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}
