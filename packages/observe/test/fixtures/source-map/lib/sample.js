export function outer(n) {
  return { value: inner(n) };
}
export const inner = (n) => n * 2;
//# sourceMappingURL=sample.js.map
