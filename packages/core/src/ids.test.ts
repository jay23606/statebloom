import { describe, expect, it } from 'vitest';
import { asEntityId, asIntentId, isUuid } from './ids.js';

describe('branded ids', () => {
  it('are zero-cost: branding does not mangle the runtime value', () => {
    const raw = 'task_42';
    expect(asEntityId(raw)).toBe(raw);
    expect(asIntentId('intent_1')).toBe('intent_1');
    // Identity at runtime — the brand exists only in the type system.
    expect(Object.is(asEntityId(raw), raw)).toBe(true);
  });

  it('isUuid narrows valid v1-v8 uuids and rejects others', () => {
    expect(isUuid('00000000-0000-4000-8000-000000000000')).toBe(true);
    expect(isUuid('not-a-uuid')).toBe(false);
    expect(isUuid('')).toBe(false);
  });
});
