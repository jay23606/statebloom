// `cx`: the shared, `clsx`-shaped class-name composition helper, and this package's answer to "how
// do I build a dynamic `class` string?". `template-directives.ts` points here when it declines to
// curate lit-html's `classMap` (see that file's "reject classMap/styleMap" design decision). Use it
// instead of a private `parts.filter(Boolean).join(' ')` helper.
//
// Dependency-free by contract: this is not a re-export of the `clsx` npm package. StateBloom keeps
// a minimal external contract (lit-html + signals; see the README's "2-dependency" framing), so a
// ~200-byte, single-file reimplementation of clsx's well-understood shape is preferable to adding a
// dependency to `@statebloom/view`. It matches clsx's semantics (see below), so the mental model
// transfers unchanged for anyone coming from the React/Tailwind ecosystem.
//
// An application-level `cn` is a different job: `twMerge(clsx(...))` resolves
// conflicting Tailwind utilities (`px-2` vs `px-4`, last wins) and legitimately depends on
// `tailwind-merge` (`@statebloom/ui` ships one, see its `merge` entry). That Tailwind-class-conflict
// concern is styling-specific and stays out of this package; `cx`
// here is the framework-level, Tailwind-agnostic string composer with no merge/dedupe behaviour.
//
// clsx semantics (matched exactly):
//   - string  → included as-is when non-empty
//   - number  → included as its string form when truthy (0 and NaN are filtered)
//   - null / undefined / false / true / '' → skipped (`true` is truthy but contributes no token)
//   - array   → each element processed recursively (arbitrary nesting)
//   - object  → each own-enumerable key included iff its value is truthy (`{ active: isActive }`)
//   - result  → space-joined in argument / insertion order, with no de-duplication (clsx doesn't dedupe)

/**
 * The recursive input shape `cx` accepts. A superset of `string | undefined`, so a plain `cx(base,
 * extra)` call with optional strings type-checks.
 */
export type CxInput =
  | string
  | number
  | boolean
  | null
  | undefined
  | Record<string, unknown>
  | CxInput[];

/**
 * Compose a `class` attribute string from `clsx`-shaped inputs: strings and truthy numbers are
 * included verbatim, `null`/`undefined`/`false`/`true`/`''`/`0`/`NaN` are dropped, object keys are
 * emitted when their value is truthy (`{ active: isActive }`), and nested arrays are flattened
 * recursively. Tokens are space-joined in order and never de-duplicated.
 *
 * ```ts
 * cx('flex', condition && 'active', { hidden: !visible }, ['gap-2', size === 'lg' && 'p-4']);
 * // e.g. → 'flex active gap-2 p-4'
 * ```
 *
 * Binding the result with a plain `class=${cx(...)}` interpolation is sufficient: lit-html's
 * `AttributePart` already skips the DOM write when the composed string is unchanged, which is why
 * no `classMap` directive is curated (see `template-directives.ts`'s design decision).
 */
export function cx(...inputs: CxInput[]): string {
  const tokens: string[] = [];
  appendTokens(inputs, tokens);
  return tokens.join(' ');
}

/** Recursively collect the truthy class tokens contributed by one `cx` input into `tokens`. */
function appendTokens(input: CxInput, tokens: string[]): void {
  // Filters every falsy scalar in one check: '', 0, NaN, false, null, undefined. Truthy values fall
  // through to the type-specific handling below.
  if (!input) return;
  if (typeof input === 'string') {
    tokens.push(input);
    return;
  }
  if (typeof input === 'number') {
    tokens.push(String(input));
    return;
  }
  if (typeof input === 'boolean') {
    // `true` is truthy but, like clsx, contributes no token of its own.
    return;
  }
  if (Array.isArray(input)) {
    for (const element of input) appendTokens(element, tokens);
    return;
  }
  // Plain object (Record): emit each own-enumerable key whose value is truthy.
  for (const key of Object.keys(input)) {
    if (input[key]) tokens.push(key);
  }
}
