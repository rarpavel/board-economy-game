/** #111 decision 5: the device hash of a seat (user agent + client IP key, keyed). */
import { describe, expect, it } from 'vitest';
import { deviceHash, deviceKey } from './device.ts';

const KEY = deviceKey('test-secret-0123456789-abcdefghijklmnop');
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)';

describe('deviceHash', () => {
  it('same user agent and address → same hash; either one different → another', () => {
    const a = deviceHash(KEY, UA, '203.0.113.9');
    expect(a).not.toBeNull();
    expect(deviceHash(KEY, UA, '203.0.113.9')).toBe(a);
    expect(deviceHash(KEY, UA, '203.0.113.10')).not.toBe(a);
    expect(deviceHash(KEY, `${UA} Safari`, '203.0.113.9')).not.toBe(a);
    expect(deviceHash(KEY, UA, '2001:db8:1:2::/64')).not.toBe(a);
  });

  it('another key gives another hash; the inputs are not in it', () => {
    const a = deviceHash(KEY, UA, '203.0.113.9') ?? '';
    expect(
      deviceHash(deviceKey('another-secret-0123456789-abcdefghij'), UA, '203.0.113.9'),
    ).not.toBe(a);
    expect(a).not.toContain('203');
  });

  it('no key, no user agent, unknown or loopback address → no hash (fail closed)', () => {
    expect(deviceHash(null, UA, '203.0.113.9')).toBeNull();
    expect(deviceHash(KEY, '', '203.0.113.9')).toBeNull();
    expect(deviceHash(KEY, undefined, '203.0.113.9')).toBeNull();
    expect(deviceHash(KEY, UA, 'unknown')).toBeNull();
    expect(deviceHash(KEY, UA, null)).toBeNull();
    expect(deviceHash(KEY, UA, '127.0.0.1')).toBeNull();
    expect(deviceHash(KEY, UA, '::1')).toBeNull();
  });
});
