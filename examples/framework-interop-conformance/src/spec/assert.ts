// The assertion vocabulary the shared specification is written in.
//
// Not `expect` from vitest. The same specification runs twice (once under vitest + happy-dom in
// `src/conformance.test.ts`, and once inside a real browser page driven by
// `scripts/check-framework-interop-conformance.mjs`), and only one of those has a test runner in
// scope. A thrown `Error` is the one failure channel both legs understand, so these helpers are
// the whole vocabulary; vitest reports the throw as an ordinary test failure and the browser leg
// records its message.

import { asHtmlElement } from './as-html-element.js';

export class ConformanceAssertionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConformanceAssertionError';
  }
}

function fail(message: string): never {
  throw new ConformanceAssertionError(message);
}

export function assertTrue(condition: boolean, what: string): void {
  if (!condition) fail(`expected ${what}`);
}

export function assertEqual<T>(actual: T, expected: T, what: string): void {
  if (!Object.is(actual, expected)) {
    fail(`expected ${what} to be ${describe(expected)}, got ${describe(actual)}`);
  }
}

/** Reference identity, stated as its own assertion because "is it the same node" is the question
 * scenarios 4, 5 and 8 turn on, and `assertEqual`'s message would read as a value comparison. */
export function assertSameNode(actual: unknown, expected: unknown, what: string): void {
  if (!Object.is(actual, expected))
    fail(`expected ${what} to be the SAME node, but it was replaced`);
}

export function assertDifferentNode(actual: unknown, expected: unknown, what: string): void {
  if (Object.is(actual, expected))
    fail(`expected ${what} to be a DIFFERENT node, but it was reused`);
}

/** The shape scenario 10 needs: a count that must be inside an explicit window. A bare lower bound
 * would still pass under an unbounded loop. */
export function assertWithin(actual: number, min: number, max: number, what: string): void {
  if (!Number.isFinite(actual) || actual < min || actual > max) {
    fail(`expected ${what} to be within [${min}, ${max}], got ${actual}`);
  }
}

export function assertNotNull<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined)
    fail(`expected ${what} to exist, got ${String(value)}`);
  return value;
}

function describe(value: unknown): string {
  if (typeof value === 'string') return JSON.stringify(value);
  if (value === null || value === undefined) return String(value);
  if (typeof value === 'object') {
    const element = asHtmlElement(value);
    return element === null ? '[object]' : `<${element.tagName.toLowerCase()}>`;
  }
  return String(value);
}
