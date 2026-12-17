import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  contrastRatio,
  renderTokensCss,
  THEMES,
  themeColours,
} from '../../scripts/gen-ui-tokens.mjs';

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

describe.each(['light', ...THEMES.map(({ name }) => name)])('%s theme: tone ladder', (theme) => {
  const colours = themeColours(JSON.parse(tokensJson), theme);
  const colour = (name: string): [number, number, number] => {
    const found = colours.get(name);
    if (found === undefined) throw new Error(`no --${name} in ${theme}`);
    return found;
  };
  const surface = colour('surface');

  // Every tone family sits on the same ladder: a `-soft` chip is a tint of the surface it sits on,
  // and a `-strong` fill (the default primary button) stands apart from it. A family that reuses
  // the other appearance's values (a near-white `-soft` and a mid-gray `-strong` in dark) fails both.
  it.each(['accent', 'neutral', 'info', 'success', 'warning', 'danger'])('%s', (tone) => {
    expect(contrastRatio(colour(`${tone}-soft`), surface)).toBeLessThan(1.5);
    expect(contrastRatio(colour(`${tone}-strong`), surface)).toBeGreaterThanOrEqual(3);
  });
});
