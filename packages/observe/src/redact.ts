// PII redaction, enforced by the type system. A `Redacted` value can only be
// produced by `redact()`, so it is impossible to place raw params into a trace event
// without first stripping string content. Numbers/booleans pass through (window and
// pagination params are the useful, non-PII signal for perf debugging); strings — which
// carry titles, names, free text — are replaced with a type tag; structure is preserved
// so the dev inspector can still render the shape.

import type { Brand } from '@statebloom/core';

/** Opaque, redacted payload. The brand makes redaction unforgeable. */
export type Redacted = Brand<unknown, 'Redacted'>;

const STRING_TAG = '‹str›';
const FN_TAG = '‹fn›';
const SYMBOL_TAG = '‹sym›';
const NUM_TAG = '‹num›';
const MAX_DEPTH = 4;

/** Options for {@link redact}. */
export interface RedactOptions {
  /**
   * `'keep'` (default): numbers pass through and bigints become numbers — right for projection
   * params, where window and pagination values are the useful non-PII signal. `'tag'`: numbers and
   * bigints become a type tag too, for user payloads such as an intent `change`, where a
   * number (a salary, a phone number, an OTP) is as private as a string.
   */
  numbers?: 'keep' | 'tag';
}

function redactValue(value: unknown, depth: number, tagNumbers: boolean): unknown {
  if (value === null || value === undefined) return value;
  switch (typeof value) {
    case 'number':
      return tagNumbers ? NUM_TAG : value;
    case 'boolean':
      return value;
    case 'bigint':
      return tagNumbers ? NUM_TAG : Number(value);
    case 'string':
      return STRING_TAG;
    case 'function':
      return FN_TAG;
    case 'symbol':
      return SYMBOL_TAG; // never `toString()`: `Symbol('secret')` would leak its description
    case 'object': {
      if (depth >= MAX_DEPTH) return '‹…›';
      if (Array.isArray(value)) {
        return value.slice(0, 50).map((v) => redactValue(v, depth + 1, tagNumbers));
      }
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value)) {
        // defineProperty, not `out[k] =`: an own `"__proto__"` key (e.g. from JSON.parse) would
        // otherwise hit the Object.prototype setter and swap `out`'s prototype instead of copying.
        Object.defineProperty(out, k, {
          value: redactValue(v, depth + 1, tagNumbers),
          enumerable: true,
          configurable: true,
          writable: true,
        });
      }
      return out;
    }
    default:
      return '‹?›';
  }
}

/** Strip string/PII content from arbitrary params, preserving numeric structure unless
 * `options.numbers` is `'tag'`. */
export function redact(value: unknown, options: RedactOptions = {}): Redacted {
  return redactValue(value, 0, options.numbers === 'tag') as Redacted;
}
