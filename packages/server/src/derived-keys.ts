/**
 * Keys the server can derive from its auth secret when the environment does not set them, like `deviceKey`
 * (device.ts): the VPS keeps one secret (`BETTER_AUTH_SECRET`, made once by install.sh) and every key of its own
 * follows from it, so a new key needs no new secret and no change on the machine. An explicit environment value
 * always wins. The seed is KEYS_SECRET when set (main.ts): a rotation of the auth secret pins it to the old one, so
 * these keys stay. A new seed changes them (weekly goals not chosen yet; push subscriptions stop working until the
 * player turns push on again).
 */
import { createECDH, createHash } from 'node:crypto';
import type { VapidConfig } from './push/transport.ts';

/** #114 decision 3: the key that seeds weekly goals. */
export function derivedGoalsKey(authSecret: string): string {
  return createHash('sha256').update(`rollisle:goals:${authSecret}`).digest('base64url');
}

// The order of P-256: a private key is a 32-byte integer in [1, n - 1].
const P256_ORDER = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');

/**
 * #120 decision 1: a VAPID pair for web push. `subject` is the contact push services may use (`https://` origin or
 * `mailto:`). Deterministic: every server slot and every restart sends with the same pair.
 */
export function derivedVapid(authSecret: string, subject: string): VapidConfig {
  for (let i = 0; ; i++) {
    const d = createHash('sha256').update(`rollisle:vapid:${i}:${authSecret}`).digest();
    const n = BigInt(`0x${d.toString('hex')}`);
    if (n === 0n || n >= P256_ORDER) continue; // about once in 2^32 secrets
    const ecdh = createECDH('prime256v1');
    ecdh.setPrivateKey(d);
    return {
      publicKey: ecdh.getPublicKey().toString('base64url'),
      privateKey: d.toString('base64url'),
      subject,
    };
  }
}
