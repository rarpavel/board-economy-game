/** #111 decision 5: two seats are different devices only when the user agent AND the IP part differ. */
import { describe, expect, it } from 'vitest';
import { differentDevices } from './xp.ts';

describe('differentDevices', () => {
  it('both parts must differ; a dotless hash is one opaque part', () => {
    expect(differentDevices('ua1.ip1', 'ua2.ip2')).toBe(true);
    expect(differentDevices('ua1.ip1', 'ua2.ip1')).toBe(false);
    expect(differentDevices('ua1.ip1', 'ua1.ip2')).toBe(false);
    expect(differentDevices('ua1.ip1', 'ua1.ip1')).toBe(false);
    expect(differentDevices('d0', 'd1')).toBe(true);
    expect(differentDevices('d0', 'd0')).toBe(false);
  });
});
