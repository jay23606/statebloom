import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderTokensCss } from '../../scripts/gen-ui-tokens.mjs';

// tokens.json is the source of the package's design tokens and scripts/gen-ui-tokens.mjs writes
// tokens.css from it.

const tokensJson = readFileSync(new URL('./tokens.json', import.meta.url), 'utf8');
const tokensCss = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');

describe('tokens.css generation', () => {
  it('the committed tokens.css is what tokens.json generates', () => {
    // A hand edit to tokens.css, or a tokens.json change without regenerating, fails here.
    // Remedy: node scripts/gen-ui-tokens.mjs
    expect(tokensCss).toBe(renderTokensCss(JSON.parse(tokensJson)));
  });

  it('refuses a colour token with no dark value, so dark cannot show a light colour', () => {
    const tokens = JSON.parse(tokensJson);
    delete tokens.success.soft.$extensions['app.statebloom.themes'].dark;
    expect(() => renderTokensCss(tokens)).toThrow(/success\.soft: no "dark" value/);
  });
});
