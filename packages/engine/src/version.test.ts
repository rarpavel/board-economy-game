import { describe, expect, it } from 'vitest';
import { ENGINE_VERSION } from './index.ts';

describe('ENGINE_VERSION (#62)', () => {
  it('is a semver string', () => {
    expect(ENGINE_VERSION).toMatch(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
  });
});
