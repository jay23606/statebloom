// The authoring errors thrown in every build carry their registry code and docs link, so
// `statebloom-help` and the diagnostics page can answer them. The emitters spell both out rather than
// import the registry entry, which would ship its whole text in production; this pins the two together.
import { html, render } from 'lit-html';
import { describe, expect, it } from 'vitest';
import { freshTag } from '@statebloom/testing';
import { defineView, eventType } from './define-view.js';
import { findDiagnostic } from './diagnostic-registry.js';
import { onCleanup } from './signals.js';
import { styleProperties } from './template-directives.js';

const define = (options: object) => () =>
  defineView({
    tag: freshTag('sb-test-diagnostic') as `${string}-${string}`,
    state: () => ({}),
    template: () => html`<i></i>`,
    ...options,
  });

const CASES: readonly [code: string, throws: () => unknown][] = [
  ['SB206', () => onCleanup(() => {})],
  [
    'SB207',
    () =>
      render(
        html`<div title=${styleProperties({ width: '1px' })}></div>`,
        document.createElement('div')
      ),
  ],
  ['SB304', define({ props: { aB: '', b: { default: '', attribute: 'a-b' } } })],
  ['SB305', define({ props: { x: '' }, properties: { x: null } })],
  ['SB306', define({ props: { content: '' } })],
  ['SB307', define({ events: { ' ': eventType<void>() } })],
  ['SB308', define({ cssStates: { 'is open': false } })],
];

describe('definition-time errors', () => {
  it.each(CASES)('throws %s with its code and docs link', (code, throws) => {
    const entry = findDiagnostic(code);
    expect(entry).toBeDefined();
    expect(throws).toThrow(`[${code}] `);
    expect(throws).toThrow(`See: ${entry!.url}.`);
  });
});
