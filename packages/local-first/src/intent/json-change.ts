// What a write's `change` may hold. The log in memory keeps the change and `intents` stores it as
// JSON, so it must read back from JSON as the value the log holds.

/** Thrown inside {@link copy}; {@link jsonChange} names the field. */
const UNSTORABLE = Symbol('unstorable');

function copy(value: unknown, ancestors: Set<object>): unknown {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw UNSTORABLE;
    return value === 0 ? 0 : value; // JSON writes -0 as 0
  }
  if (typeof value !== 'object' || ancestors.has(value)) throw UNSTORABLE;
  ancestors.add(value);
  let result: unknown;
  if (Array.isArray(value)) {
    // `Array.from` visits holes, which read as `undefined` and are refused like it.
    result = Array.from(value, (item) => copy(item, ancestors));
  } else {
    // A plain object, of this realm or another, has no prototype above `Object.prototype`. A `Map`,
    // a `Date` or a class instance does.
    const prototype = Object.getPrototypeOf(value) as object | null;
    if (prototype !== null && Object.getPrototypeOf(prototype) !== null) throw UNSTORABLE;
    if (Object.getOwnPropertySymbols(value).length > 0 || 'toJSON' in value) throw UNSTORABLE;
    result = copyRecord(value, ancestors);
  }
  ancestors.delete(value);
  return result;
}

function copyRecord(record: object, ancestors: Set<object>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(record).flatMap(([key, value]) =>
      value === undefined ? [] : [[key, copy(value, ancestors)]]
    )
  );
}

/**
 * The copy of `change` that reads the same in memory and after a round trip through JSON: keys
 * holding `undefined` are dropped and `-0` is `0`, at any depth. It shares nothing with `change`,
 * so mutating that afterwards does not reach the log.
 *
 * @throws Error when JSON cannot round-trip a value of it: a non-finite number, `undefined` or a
 * hole in an array, a function, symbol or bigint, a cycle, or an object that is not a plain object
 * or array (a `Date`, `Map`, `Set` or class instance, for example).
 */
export function jsonChange<T extends object>(entityId: string, change: T): T {
  const ancestors = new Set<object>([change]);
  return Object.fromEntries(
    Object.entries(change).flatMap(([field, value]) => {
      if (value === undefined) return [];
      try {
        return [[field, copy(value, ancestors)]];
      } catch (error) {
        if (error !== UNSTORABLE) throw error;
        throw new Error(
          `intent for ${entityId} has a change JSON cannot store, at field "${field}"`
        );
      }
    })
  ) as T;
}
