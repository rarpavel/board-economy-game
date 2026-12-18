/** #95: the «Перша гра» preset is a create option (additive: PROTOCOL_VERSION stays). */
import { describe, expect, it } from 'vitest';
import { CreateMatchOptions, PROTOCOL_VERSION } from './index.ts';

const base = { protocolVersion: PROTOCOL_VERSION, seats: 4 };

describe('preset create option', () => {
  it('accepts firstGame or nothing, nothing else', () => {
    expect(CreateMatchOptions.safeParse({ ...base, preset: 'firstGame' }).success).toBe(true);
    expect(CreateMatchOptions.safeParse(base).success).toBe(true);
    expect(CreateMatchOptions.safeParse({ ...base, preset: 'other' }).success).toBe(false);
    expect(CreateMatchOptions.safeParse({ ...base, preset: null }).success).toBe(false);
  });
});
