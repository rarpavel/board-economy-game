/**
 * #111 decision 5: «different devices» for the league is a heuristic (documented in the spec): the room records,
 * per human seat at the start, a keyed hash of the socket's user agent and client IP (IPv4, or the IPv6 /64 from
 * `ipKey`). Two seats with the same hash are one device. Unknown parts give no hash, and no hash never counts as a
 * different device (fail closed). The key comes from the auth secret, so the hash cannot be reversed by trying
 * user agents and addresses without it; the meta job clears it once it has used it.
 */
import { createHash, createHmac } from 'node:crypto';
import { isLoopback } from './rate-limit.ts';

/** A key of its own for device hashes, derived from the server's auth secret. */
export function deviceKey(authSecret: string): Buffer {
  return createHash('sha256').update(`rollisle:device:${authSecret}`).digest();
}

export function deviceHash(
  key: Buffer | null,
  userAgent: string | null | undefined,
  ip: string | null | undefined,
): string | null {
  const ua = userAgent?.trim() ?? '';
  const addr = ip?.trim() ?? '';
  if (key === null || ua === '' || addr === '' || addr === 'unknown' || isLoopback(addr))
    return null;
  return createHmac('sha256', key).update(`${ua}\n${addr}`).digest('base64url');
}
