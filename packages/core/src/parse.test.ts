import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { zodParser, envParser, unwrapOrThrow, parseRows, parseError, safeParse } from './parse.js';
import { summarizeError } from './errors.js';
import type { ParseResult } from './parse.js';
import { ok, err, map, flatMap, combine, all } from './result.js';

describe('Result helpers', () => {
  it('map should transform value', () => {
    const result = ok(1);
    const transformed = map(result, (n) => n + 1);
    expect(transformed).toEqual(ok(2));
  });

  it('map should pass through error', () => {
    const result = err('fail');
    const transformed = map(result, (n: number) => n + 1);
    expect(transformed).toEqual(err('fail'));
  });

  it('flatMap should chain results', () => {
    const result = ok(1);
    const transformed = flatMap(result, (n) => ok(n + 1));
    expect(transformed).toEqual(ok(2));
  });

  it('combine should merge record of results', () => {
    const results = {
      a: ok(1),
      b: ok('test'),
    };
    const combined = combine(results);
    expect(combined).toEqual(ok({ a: 1, b: 'test' }));
  });

  it('combine should stop at first error', () => {
    const results = {
      a: ok(1),
      b: err('fail'),
      c: ok(3),
    };
    const combined = combine(results);
    expect(combined).toEqual(err('fail'));
  });

  it('all should merge array of results', () => {
    const results = [ok(1), ok(2)];
    const combined = all(results);
    expect(combined).toEqual(ok([1, 2]));
  });
});

describe('ZodParser', () => {
  const schema = z.object({
    id: z.string().uuid(),
    name: z.string(),
  });
  const parser = zodParser(schema);

  it('should parse valid input', () => {
    const input = { id: '00000000-0000-4000-8000-000000000000', name: 'test' };
    const result = parser.parse(input);
    expect(result).toEqual(ok(input));
  });

  it('should return error for invalid input', () => {
    const input = { id: 'invalid', name: 'test' };
    const result = parser.parse(input);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('validation_failed');
      expect(result.error.message.toLowerCase()).toContain('id: invalid uuid');
    }
  });
});

describe('envParser', () => {
  it('should parse from record', () => {
    const schema = z.object({ PORT: z.coerce.number() });
    const result = envParser(schema, { PORT: '3000' });
    expect(result).toEqual(ok({ PORT: 3000 }));
  });
});

describe('parseRows', () => {
  // A boundary parser: unknown -> Result<{ n: number }>. Parses once, never throws.
  const parsePositive = (raw: unknown): ParseResult<{ n: number }> => {
    if (typeof raw !== 'number' || !Number.isInteger(raw) || raw <= 0) {
      return err(parseError(`not a positive integer: ${String(raw)}`));
    }
    return ok({ n: raw });
  };

  it('keeps good rows and collects rejects with their index (partial success)', () => {
    const result = parseRows([1, 'x', 2, -3], parsePositive);
    expect(result.rows).toEqual([{ n: 1 }, { n: 2 }]);
    expect(result.rejects.map((r) => r.index)).toEqual([1, 3]);
    expect(result.rejects[0]?.raw).toBe('x');
    expect(result.rejects[0]?.error.kind).toBe('parse');
  });

  it('returns all rows and no rejects when every row parses', () => {
    const result = parseRows([1, 2, 3], parsePositive);
    expect(result.rows).toHaveLength(3);
    expect(result.rejects).toHaveLength(0);
  });

  it('never throws even when the row parser throws', () => {
    const thrower = (): ParseResult<number> => {
      throw new Error('boom');
    };
    const result = parseRows([1, 2], thrower);
    expect(result.rows).toHaveLength(0);
    expect(result.rejects).toHaveLength(2);
    expect(result.rejects[0]?.error.cause).toEqual(new Error('boom'));
  });

  it('handles an empty input', () => {
    expect(parseRows([], parsePositive)).toEqual({ rows: [], rejects: [] });
  });
});

describe('safeParse', () => {
  it('keeps a thrown message, which can quote the input, in `cause` and out of the summary', () => {
    const thrown = new SyntaxError(
      'Unexpected token in JSON at {"email":"carol@example.com","token":"s3cr3t"} for bob@example.com'
    );
    const result = safeParse(
      {
        parse: (): ParseResult<number> => {
          throw thrown;
        },
      },
      'input'
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.cause).toBe(thrown);
      const summary = summarizeError(result.error);
      expect(JSON.stringify(summary)).not.toMatch(/example\.com|s3cr3t/);
      expect(summary).toEqual({ kind: 'parse', message: 'parser threw' });
    }
  });
});

describe('unwrapOrThrow', () => {
  it('should return value for ok result', () => {
    expect(unwrapOrThrow(ok(1))).toBe(1);
  });

  it('should throw for error result', () => {
    const error = parseError('fail', 'test', ['a']);
    expect(() => unwrapOrThrow(err(error))).toThrow('fail');
  });
});
