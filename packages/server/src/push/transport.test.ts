/** #120: only endpoints of known push services are stored or called; VAPID comes from env or push is off. */
import webpush from 'web-push';
import { describe, expect, it } from 'vitest';
import { isPushEndpoint, vapidFromEnv } from './transport.ts';

describe('push endpoints', () => {
  it('accepts the browsers’ push services over https only', () => {
    for (const ok of [
      'https://fcm.googleapis.com/fcm/send/abc',
      'https://updates.push.services.mozilla.com/wpush/v2/abc',
      'https://wns2-db5p.notify.windows.com/w/?token=abc',
      'https://web.push.apple.com/QK1abc',
    ])
      expect(isPushEndpoint(ok), ok).toBe(true);
    for (const bad of [
      'http://fcm.googleapis.com/fcm/send/abc',
      'https://fcm.googleapis.com.evil.example/x',
      'https://evilfcm.googleapis.com.example/x',
      'https://notfcm.googleapis.co/x',
      'https://fcm.googleapis.com:8443/x',
      'https://user:pw@fcm.googleapis.com/x',
      'https://127.0.0.1/x',
      'https://localhost/x',
      'not a url',
    ])
      expect(isPushEndpoint(bad), bad).toBe(false);
  });
});

describe('VAPID from env', () => {
  it('needs a well formed pair and a mailto: or https: subject', () => {
    const keys = webpush.generateVAPIDKeys();
    const env = {
      VAPID_PUBLIC_KEY: keys.publicKey,
      VAPID_PRIVATE_KEY: keys.privateKey,
      VAPID_SUBJECT: 'https://rollisle.example',
    };
    expect(vapidFromEnv(env)).toEqual({
      publicKey: keys.publicKey,
      privateKey: keys.privateKey,
      subject: 'https://rollisle.example',
    });
    expect(vapidFromEnv({})).toBeNull();
    expect(vapidFromEnv({ ...env, VAPID_SUBJECT: '' })).toBeNull();
    expect(vapidFromEnv({ ...env, VAPID_PRIVATE_KEY: 'short' })).toBeNull();
    expect(vapidFromEnv({ ...env, VAPID_PUBLIC_KEY: keys.privateKey })).toBeNull();
  });
});
