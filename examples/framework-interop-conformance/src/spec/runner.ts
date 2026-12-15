// The shared case runner. Both legs drive the specification through this, so "what counts as a
// pass", including the console assertion applied after every case, is defined once.
import type { ConformanceCase, ConformanceEnvironment } from './conformance-spec.js';
import type { HostAdapter } from './types.js';

export interface CaseOutcome {
  readonly detail: string | null;
  readonly id: string;
  readonly pass: boolean;
  readonly skipped: boolean;
}

export async function runCase(
  conformanceCase: ConformanceCase,
  adapter: HostAdapter,
  env: ConformanceEnvironment
): Promise<CaseOutcome> {
  const id = `${adapter.name}:${conformanceCase.id}`;

  if (conformanceCase.requires === 'real-browser' && !env.realBrowser) {
    return { detail: 'requires a real browser engine', id, pass: true, skipped: true };
  }

  env.resetConsole();
  try {
    await conformanceCase.run(adapter, env);
  } catch (error) {
    return { detail: describeError(error), id, pass: false, skipped: false };
  }

  // Scenario 9's console requirement, applied to every case rather than only its own: a framework
  // warning is a failure at the point it was raised, not at the point someone remembers to look.
  const messages = env.consoleMessages();
  if (messages.length > 0) {
    return { detail: `console output: ${messages.join(' | ')}`, id, pass: false, skipped: false };
  }

  return { detail: null, id, pass: true, skipped: false };
}

function describeError(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  return String(error);
}
