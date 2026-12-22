import {
  createECDH,
  createSign,
  createVerify,
  createPublicKey,
  createPrivateKey,
} from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { derivedGoalsKey, derivedVapid } from './derived-keys.ts';
import { vapidFromEnv } from './push/transport.ts';

describe('derived keys', () => {
  it('goals key: stable per secret, differs between secrets and from the secret', () => {
    expect(derivedGoalsKey('a'.repeat(64))).toBe(derivedGoalsKey('a'.repeat(64)));
    expect(derivedGoalsKey('a'.repeat(64))).not.toBe(derivedGoalsKey('b'.repeat(64)));
    expect(derivedGoalsKey('secret')).not.toContain('secret');
  });

  it('VAPID pair: stable, passes vapidFromEnv, and the public key belongs to the private key', () => {
    const v = derivedVapid('a'.repeat(64), 'https://play.rollisle.com');
    expect(derivedVapid('a'.repeat(64), 'https://play.rollisle.com')).toEqual(v);
    expect(derivedVapid('b'.repeat(64), 'https://play.rollisle.com').publicKey).not.toBe(
      v.publicKey,
    );
    expect(
      vapidFromEnv({
        VAPID_PUBLIC_KEY: v.publicKey,
        VAPID_PRIVATE_KEY: v.privateKey,
        VAPID_SUBJECT: v.subject,
      }),
    ).toEqual(v);
    const ecdh = createECDH('prime256v1');
    ecdh.setPrivateKey(Buffer.from(v.privateKey, 'base64url'));
    expect(ecdh.getPublicKey().toString('base64url')).toBe(v.publicKey);
    // Signs as ES256 the way web-push does, and the public key verifies it.
    const pub = Buffer.from(v.publicKey, 'base64url');
    const jwk = {
      kty: 'EC',
      crv: 'P-256',
      x: pub.subarray(1, 33).toString('base64url'),
      y: pub.subarray(33).toString('base64url'),
    };
    const sig = createSign('SHA256')
      .update('payload')
      .sign(createPrivateKey({ key: { ...jwk, d: v.privateKey }, format: 'jwk' }));
    expect(
      createVerify('SHA256')
        .update('payload')
        .verify(createPublicKey({ key: jwk, format: 'jwk' }), sig),
    ).toBe(true);
  });
});
