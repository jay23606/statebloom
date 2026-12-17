#!/usr/bin/env node
// scripts/gen-ui-tokens.mjs
//
// Generates packages/ui/tokens.css from packages/ui/tokens.json, the single source of
// @statebloom/ui's design tokens. tokens.css is never edited by hand: change tokens.json and run
// `node scripts/gen-ui-tokens.mjs` (or `node scripts/check-statebloom-generated.mjs --write`, which
// runs this too). `node scripts/check-statebloom-generated.mjs` regenerates and fails when the
// committed tokens.css differs, so CI catches a hand edit or a forgotten regeneration.
//
// What tokens.css gets, in this order (packages/ui/README.md § Design tokens has the rationale):
//   - the light block on `:where(:root, [data-theme='light'], [data-theme='system'])`: every token
//     with `rootVar !== false` and no `theme: true`, aliases resolved to literals;
//   - each other theme (`THEMES` below) twice, pinned by `data-theme` and inside its `prefers-*`
//     media query for an element with no theme pinned: the colour tokens only, with the value from
//     the token's `$extensions["app.statebloom.themes"][theme]`;
//   - `@theme inline`, the Tailwind bridge: `--color-<name>: var(--<name>)` for every colour token
//     with `bridge !== false` (a `rootVar: false` alias points at its target's custom property),
//     and `--<name>: var(--<target>)` for a bridged `rootVar: false` alias of another type, whose
//     name is already a Tailwind key (`radius.control` → `--radius-control: var(--sb-radius-md)`);
//   - `@theme`: the tokens with `theme: true`, as literals (Tailwind theme keys such as
//     `--text-2xs`, `--shadow-raised`, `--z-index-toast`);
//   - `@media print`: the light colour values for every element, whatever the theme.
//
// It also stamps the WCAG 2 contrast of the pairs `button()` and `badge()` paint with, per theme,
// into the `<!-- generated:ui-token-contrast -->` region of guides/design_system_tokens.md, so the
// table always reports the shipped values.
//
// Dependency-free on purpose: the token format is DTCG 2025.10 and this script reads only the
// subset tokens.json uses (oklch and srgb colours, dimension, duration, number, cubicBezier,
// shadow, `{group.token}` aliases). Anything else fails here rather than emitting a wrong value.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCliArgsOrExit } from './lib/cli-args.mjs';
import { isEntryPoint } from './lib/entry-point.mjs';
import { stampRegions } from './lib/statebloom-generated.mjs';

/** Repository-relative paths this generator reads and writes. */
export const UI_TOKENS_JSON = 'packages/ui/tokens.json';
export const UI_TOKENS_CSS = 'packages/ui/tokens.css';
export const UI_TOKENS_GUIDE = 'guides/design_system_tokens.md';
/** The committed files this generator writes. */
export const UI_TOKEN_ARTIFACTS = [UI_TOKENS_CSS, UI_TOKENS_GUIDE];

const THEMES_EXTENSION = 'app.statebloom.themes';
const TAILWIND_EXTENSION = 'app.statebloom.tailwind';

/** The themes besides light. Every literal colour token carries a value for each. */
export const THEMES = [
  { name: 'dark', colorScheme: 'dark', media: '(prefers-color-scheme: dark)' },
  { name: 'high-contrast', colorScheme: 'light', media: '(prefers-contrast: more)' },
];

const LIGHT_SELECTOR = ":where(:root, [data-theme='light'], [data-theme='system'])";
const SYSTEM_SELECTOR = ":where(:root:not([data-theme]), [data-theme='system'])";
const PRINT_SELECTOR = ':where(:root, [data-theme])';

const BANNER = `/*
 * @statebloom/ui — design tokens. GENERATED FILE — DO NOT EDIT.
 *
 * Source:     packages/ui/tokens.json (DTCG 2025.10)
 * Regenerate: node scripts/gen-ui-tokens.mjs
 * Rationale, scope and usage: packages/ui/README.md § Design tokens
 *
 * Themes: set data-theme="light" | "dark" | "high-contrast" | "system" on <html>
 * or on any element to theme its subtree. With no data-theme on <html>, or "system", the
 * OS preference decides: prefers-contrast: more, then prefers-color-scheme: dark, else
 * light. Every selector is zero-specificity, so your own :root overrides always win.
 * Print always uses the light tokens, whatever data-theme or the OS says.
 */
`;

const FLAG_DEFAULTS = { prefix: true, rootVar: true, bridge: true, theme: false };

/**
 * Flatten tokens.json into its tokens, in file order:
 * `{ path, name, type, token, flags, groupDescription }`. `name` is the CSS name without `--`:
 * the group and token keys joined by `-`, with no group segment under `prefix: false` and no token
 * segment for `DEFAULT`. `groupDescription` is set on a group's first token only.
 */
export function flattenTokens(tokens) {
  const list = [];
  for (const [groupKey, group] of Object.entries(tokens)) {
    if (groupKey.startsWith('$')) continue;
    const extension = group.$extensions?.[TAILWIND_EXTENSION] ?? {};
    for (const key of Object.keys(extension)) {
      if (!(key in FLAG_DEFAULTS)) {
        throw new Error(`${groupKey}: unknown ${TAILWIND_EXTENSION} field "${key}"`);
      }
    }
    const flags = { ...FLAG_DEFAULTS, ...extension };
    if (flags.theme && flags.rootVar) {
      throw new Error(`${groupKey}: a theme: true group also needs rootVar: false`);
    }
    let groupDescription = group.$description;
    for (const [key, token] of Object.entries(group)) {
      if (key.startsWith('$')) continue;
      const path = `${groupKey}.${key}`;
      if (token === null || typeof token !== 'object' || !('$value' in token)) {
        throw new Error(`${path}: nested groups are not supported; give it a $value`);
      }
      const type = token.$type ?? group.$type;
      if (type === undefined) throw new Error(`${path}: no $type on the token or its group`);
      const segments = [flags.prefix ? groupKey : null, key === 'DEFAULT' ? null : key];
      const name = segments.filter((segment) => segment !== null).join('-');
      list.push({ path, name, type, token, flags, groupDescription });
      groupDescription = undefined;
    }
  }
  const names = new Set();
  for (const { path, name } of list) {
    if (names.has(name)) throw new Error(`${path}: CSS name --${name} is already taken`);
    names.add(name);
  }
  return list;
}

const ALIAS = /^\{([^{}]+)\}$/;

/** The token an alias `$value` points at, or `undefined` for a literal. */
function aliasTarget(entry, byPath) {
  const { $value } = entry.token;
  if (typeof $value !== 'string') return undefined;
  const match = ALIAS.exec($value);
  if (match === null) {
    throw new Error(`${entry.path}: "${$value}" is neither a literal nor an alias`);
  }
  const target = byPath.get(match[1]);
  if (target === undefined) {
    throw new Error(`${entry.path}: alias target ${match[1]} does not exist`);
  }
  if (target.type !== entry.type) {
    throw new Error(`${entry.path}: a ${entry.type} cannot alias ${target.path}, a ${target.type}`);
  }
  return target;
}

/**
 * The raw DTCG value of `entry` in `theme` ('light' or a `THEMES` name), aliases followed.
 * A literal colour must carry every theme; any other literal is theme-independent.
 */
function rawValue(entry, theme, byPath, seen = new Set()) {
  if (seen.has(entry.path)) throw new Error(`${entry.path}: alias cycle`);
  seen.add(entry.path);
  const target = aliasTarget(entry, byPath);
  if (target !== undefined) return rawValue(target, theme, byPath, seen);
  const themed = entry.token.$extensions?.[THEMES_EXTENSION];
  if (entry.type !== 'color') {
    if (themed !== undefined) throw new Error(`${entry.path}: only colours vary per theme`);
    return entry.token.$value;
  }
  for (const { name } of THEMES) {
    if (themed?.[name] === undefined) {
      throw new Error(`${entry.path}: no "${name}" value in $extensions["${THEMES_EXTENSION}"]`);
    }
  }
  for (const name of Object.keys(themed)) {
    if (!THEMES.some((known) => known.name === name)) {
      throw new Error(`${entry.path}: unknown theme "${name}" in ${THEMES_EXTENSION}`);
    }
  }
  return theme === 'light' ? entry.token.$value : themed[theme];
}

/** A number as CSS writes it, rounded to 4 places to drop float noise (20.000000000000004). */
const num = (n) => String(Math.round(n * 1e4) / 1e4);

function cssColor(color, path) {
  const alpha = color.alpha === undefined || color.alpha === 1 ? '' : ` / ${num(color.alpha)}`;
  if (color.colorSpace === 'oklch') return `oklch(${color.components.map(num).join(' ')}${alpha})`;
  if (color.colorSpace === 'srgb') {
    return `rgb(${color.components.map((c) => num(c * 255)).join(' ')}${alpha})`;
  }
  throw new Error(`${path}: colour space "${color.colorSpace}" is not supported`);
}

function cssDimension({ value, unit }, { zeroless = false } = {}) {
  return zeroless && value === 0 ? '0' : `${num(value)}${unit}`;
}

function cssShadowLayer(layer, path) {
  if (layer.inset) throw new Error(`${path}: inset shadows are not supported`);
  const lengths = [layer.offsetX, layer.offsetY, layer.blur, layer.spread];
  const css = lengths.map((length) => cssDimension(length, { zeroless: true }));
  return [...css, cssColor(layer.color, path)].join(' ');
}

function cssValue(type, value, path) {
  switch (type) {
    case 'color':
      return cssColor(value, path);
    case 'dimension':
    case 'duration':
      return cssDimension(value);
    case 'number':
      return num(value);
    case 'cubicBezier':
      return `cubic-bezier(${value.map(num).join(', ')})`;
    case 'shadow':
      return (Array.isArray(value) ? value : [value])
        .map((layer) => cssShadowLayer(layer, path))
        .join(', ');
    default:
      throw new Error(`${path}: $type "${type}" is not supported`);
  }
}

/** A rule block: `selector { … }`, indented `depth` levels. */
function block(selector, lines, depth = 0) {
  const pad = '  '.repeat(depth);
  return [`${pad}${selector} {`, ...lines.map((line) => `${pad}  ${line}`), `${pad}}`].join('\n');
}

/** Render tokens.css from the parsed tokens.json. */
export function renderTokensCss(tokens) {
  const entries = flattenTokens(tokens);
  const byPath = new Map(entries.map((entry) => [entry.path, entry]));
  const value = (entry, theme) => cssValue(entry.type, rawValue(entry, theme, byPath), entry.path);

  const rootVars = entries.filter(({ flags }) => flags.rootVar && !flags.theme);
  const themed = rootVars.filter(({ type }) => type === 'color');

  const light = ['color-scheme: light;'];
  for (const entry of rootVars) {
    if (entry.groupDescription !== undefined) light.push(`/* ${entry.groupDescription} */`);
    if (entry.token.$description !== undefined) light.push(`/* ${entry.token.$description} */`);
    light.push(`--${entry.name}: ${value(entry, 'light')};`);
  }

  const themeLines = ({ name, colorScheme }) => [
    `color-scheme: ${colorScheme};`,
    ...themed.map((entry) => `--${entry.name}: ${value(entry, name)};`),
  ];

  // A colour gets Tailwind's `--color-*` key. Any other bridged token is a `rootVar: false` alias
  // whose own name is already the Tailwind key (`radius.control` → `--radius-control`).
  const bridge = [];
  for (const entry of entries) {
    const { type, flags } = entry;
    if (!flags.bridge || flags.theme || (type !== 'color' && flags.rootVar)) continue;
    let source = entry;
    while (!source.flags.rootVar) {
      source = aliasTarget(source, byPath);
      if (source === undefined) {
        throw new Error(`${entry.path}: rootVar: false needs an alias to a token that has one`);
      }
    }
    const key = type === 'color' ? `color-${entry.name}` : entry.name;
    bridge.push(`--${key}: var(--${source.name});`);
  }

  const theme = entries
    .filter(({ flags }) => flags.theme)
    .map((entry) => `--${entry.name}: ${value(entry, 'light')};`);

  const media = (query, lines) => `@media ${query} {\n${block(SYSTEM_SELECTOR, lines, 1)}\n}`;
  const print = block(PRINT_SELECTOR, themeLines({ name: 'light', colorScheme: 'light' }), 1);
  const blocks = [
    block(LIGHT_SELECTOR, light),
    ...THEMES.map((t) => block(`:where([data-theme='${t.name}'])`, themeLines(t))),
    ...THEMES.map((t) => media(t.media, themeLines(t))),
    block('@theme inline', bridge),
    block('@theme', theme),
    `@media print {\n${print}\n}`,
  ];
  return `${BANNER}\n${blocks.join('\n\n')}\n`;
}

// ── Contrast ─────────────────────────────────────────────────────────────────

/**
 * Every opaque oklch colour custom property of `theme` ('light' or a `THEMES` name), as
 * `Map<name, [l, c, h]>` keyed by the CSS name without `--`.
 */
export function themeColours(tokens, theme) {
  const entries = flattenTokens(tokens);
  const byPath = new Map(entries.map((entry) => [entry.path, entry]));
  const colours = new Map();
  for (const entry of entries) {
    if (entry.type !== 'color' || !entry.flags.rootVar) continue;
    const colour = rawValue(entry, theme, byPath);
    if (colour.colorSpace === 'oklch' && (colour.alpha ?? 1) === 1) {
      colours.set(entry.name, colour.components);
    }
  }
  return colours;
}

/** OKLCH to linear sRGB, through OKLab with Björn Ottosson's published matrices. */
function linearSrgb([l, c, h]) {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const long = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const medium = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const short = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short,
    -1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short,
    -0.0041960863 * long - 0.7034186147 * medium + 1.707614701 * short,
  ];
}

/** WCAG 2 relative luminance; a channel outside sRGB is clipped, as it is drawn. */
function luminance(colour) {
  const [r, g, b] = linearSrgb(colour).map((channel) => Math.min(1, Math.max(0, channel)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2 contrast ratio of two OKLCH colours `[l, c, h]`. */
export function contrastRatio(x, y) {
  const [lighter, darker] = [luminance(x), luminance(y)].sort((p, q) => q - p);
  return (lighter + 0.05) / (darker + 0.05);
}

/** The tone families `button()` and `badge()` paint with, by the `tone` name they accept. */
const CONTRAST_TONES = [
  ['neutral', 'neutral'],
  ['info', 'info'],
  ['success', 'success'],
  ['warning', 'warning'],
  ['destructive', 'danger'],
];

/** The pairs the table reports, as `[heading, (family) => [foreground, background]]`. */
const CONTRAST_COLUMNS = [
  ['Primary button text', (f) => [`${f}-contrast`, `${f}-strong`]],
  ['Primary button text, hovered', (f) => [`${f}-contrast`, `${f}-strong-hover`]],
  ['Primary button fill on `surface`', (f) => [`${f}-strong`, 'surface']],
  ['Badge and subtle button text', (f) => [`${f}-soft-text`, `${f}-soft`]],
  // A neutral outline or ghost button uses the plain app-fg text, not a tone colour.
  [
    'Outline and ghost button text on `surface`',
    (f) => [f === 'neutral' ? 'app-fg' : `${f}-soft-text`, 'surface'],
  ],
];

/** A Markdown table, padded the way the repository's formatter pads one. */
function markdownTable(header, rows) {
  const widths = header.map((cell, i) => Math.max(3, cell.length, ...rows.map((r) => r[i].length)));
  const line = (cells) => `| ${cells.map((cell, i) => cell.padEnd(widths[i])).join(' | ')} |`;
  return [line(header), line(widths.map((w) => '-'.repeat(w))), ...rows.map(line)].join('\n');
}

/**
 * The per-theme WCAG 2 contrast table of the text and fill pairs `button()` and `badge()` use,
 * stamped into guides/design_system_tokens.md.
 */
export function renderContrastTable(tokens) {
  const rows = [];
  for (const theme of ['light', ...THEMES.map(({ name }) => name)]) {
    const colours = themeColours(tokens, theme);
    const colour = (name) => {
      const found = colours.get(name);
      if (found === undefined) throw new Error(`contrast table: no opaque --${name} in ${theme}`);
      return found;
    };
    for (const [tone, family] of CONTRAST_TONES) {
      const ratios = CONTRAST_COLUMNS.map(([, pair]) => {
        const [fg, bg] = pair(family);
        return `${contrastRatio(colour(fg), colour(bg)).toFixed(2)}:1`;
      });
      rows.push([`\`${theme}\``, `\`${tone}\``, ...ratios]);
    }
  }
  return markdownTable(['Theme', 'Tone', ...CONTRAST_COLUMNS.map(([heading]) => heading)], rows);
}

// ── Output ───────────────────────────────────────────────────────────────────

/** Regenerate tokens.css and the guide's contrast table under `root`. */
export function generateUiTokens({ root }) {
  const tokens = JSON.parse(readFileSync(join(root, UI_TOKENS_JSON), 'utf8'));
  writeFileSync(join(root, UI_TOKENS_CSS), renderTokensCss(tokens));
  const guide = join(root, UI_TOKENS_GUIDE);
  const table = `\n\n${renderContrastTable(tokens)}\n\n`;
  writeFileSync(
    guide,
    stampRegions(readFileSync(guide, 'utf8'), { 'ui-token-contrast': table }, UI_TOKENS_GUIDE)
  );
}

if (isEntryPoint(import.meta.url)) {
  parseCliArgsOrExit({}, { usage: 'Usage: node scripts/gen-ui-tokens.mjs' });
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  generateUiTokens({ root });
  console.error(`[gen-ui-tokens] wrote ${UI_TOKEN_ARTIFACTS.join(' and ')} from ${UI_TOKENS_JSON}`);
}
