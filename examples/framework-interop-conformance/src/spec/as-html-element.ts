// Duck-typed narrowing to `HTMLElement`, mirroring
// `packages/view/src/define-unregistered-element-check.ts`'s `asElementNode`: this repo's
// `@nkzw/no-instanceof` rule forbids the obvious form, and the duck-typed one is more robust anyway:
// `instanceof Element` breaks across realms, which is the situation a host framework's ref callback
// can hand you.
const ELEMENT_NODE = 1;

export function asHtmlElement(value: unknown): HTMLElement | null {
  if (value === null || typeof value !== 'object') return null;
  // A validated boundary, where the TypeScript rules allow a cast: the `nodeType`
  // check is the validation, and the cast only names what it established.
  return Reflect.get(value, 'nodeType') === ELEMENT_NODE ? (value as HTMLElement) : null;
}
