import { describe, expect, it } from 'vitest';
import { PACKAGE_NAME } from './index.ts';

describe('@rollisle/bots', () => {
  it('exposes its package name', () => {
    expect(PACKAGE_NAME).toBe('@rollisle/bots');
  });
});
