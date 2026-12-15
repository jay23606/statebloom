// @vitest-environment node
// The internal diagnostics channel.
import { describe, expect, it, vi } from 'vitest';
import { capture, emitDiagnostic } from './diagnostics.js';

describe('diagnostics channel', () => {
  it('builds a structured event, prefixes the message with [CODE], and prints it once', () => {
    const sink = vi.fn();
    const event = emitDiagnostic(
      { code: 'SOME_CODE', message: 'hello', nodeName: 'sb-x', severity: 'warn' },
      sink
    );
    expect(event).toMatchObject({
      code: 'SOME_CODE',
      message: '[SOME_CODE] hello',
      nodeName: 'sb-x',
      severity: 'warn',
    });
    expect(sink).toHaveBeenCalledExactlyOnceWith('[SOME_CODE] hello');
  });

  it('capture() records events in order without any console spy, until stop()', () => {
    const sink = (): void => {};
    const cap = capture();
    const first = emitDiagnostic({ code: 'A', message: 'one', severity: 'warn' }, sink);
    const second = emitDiagnostic({ code: 'B', message: 'two', severity: 'error' }, sink);
    cap.stop();
    emitDiagnostic({ code: 'C', message: 'three', severity: 'warn' }, sink);
    expect(cap.events.map((e) => e.code)).toEqual(['A', 'B']);
    expect(second.sequence).toBeGreaterThan(first.sequence);
    expect('nodeName' in first).toBe(false);
  });
});
