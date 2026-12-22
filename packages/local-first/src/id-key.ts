/** The {@link idKey} of a UUID: its 32 lower-case hex digits. */
export const UUID_KEY = /^[0-9a-f]{32}$/;

/**
 * An id as eviction compares it: a UUID in any spelling Postgres reads (upper case, without
 * hyphens, in braces) as its 32 lower-case hex digits, any other id unchanged. A uuid column prints
 * the canonical form, while a `change` payload, a text column, the log in memory and the caller keep
 * the one they were given.
 */
export function idKey(id: string): string {
  const hex = id.toLowerCase().replaceAll(/[{}-]/g, '');
  return UUID_KEY.test(hex) ? hex : id;
}
