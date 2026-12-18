/**
 * #120 decision 1: sending one Web Push message with VAPID (`web-push`). Behind an interface so tests use a fake
 * push service. Only endpoints of the known browser push services are accepted (no request to arbitrary URLs).
 */
import webpush from 'web-push';

export interface PushTarget {
  readonly endpoint: string;
  readonly p256dh: string;
  readonly auth: string;
}

/** `gone`: the push service no longer knows the subscription (404/410); it is deleted. */
export type PushResult = 'ok' | 'gone' | 'failed';

export interface PushTransport {
  send(target: PushTarget, payload: string, urgent: boolean): Promise<PushResult>;
}

export interface VapidConfig {
  readonly publicKey: string;
  readonly privateKey: string;
  /** `mailto:` or `https:` contact the push services may use (VAPID `sub`). */
  readonly subject: string;
}

/** Hosts of the push services browsers use (Chrome/Edge via FCM, Firefox, Windows, Safari). */
const PUSH_HOSTS = [
  'fcm.googleapis.com',
  'android.googleapis.com',
  'push.services.mozilla.com',
  'notify.windows.com',
  'push.apple.com',
] as const;

/** An https URL on a known push service (the host or a subdomain of it). */
export function isPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.port !== '' || url.username !== '' || url.password !== '')
    return false;
  const host = url.hostname.toLowerCase();
  return PUSH_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}

/** How long the push service keeps an undelivered message: a friend's invite goes stale within the hour. */
const URGENT_TTL_SEC = 60 * 60;
const TTL_SEC = 24 * 60 * 60;

export function webPushTransport(vapid: VapidConfig): PushTransport {
  return {
    async send(target, payload, urgent) {
      if (!isPushEndpoint(target.endpoint)) return 'gone';
      try {
        await webpush.sendNotification(
          { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
          payload,
          {
            vapidDetails: vapid,
            TTL: urgent ? URGENT_TTL_SEC : TTL_SEC,
            urgency: urgent ? 'high' : 'normal',
            timeout: 10_000,
            // RFC 8291, the encoding every current push service takes (stated, so a library default never changes it).
            contentEncoding: webpush.supportedContentEncodings.AES_128_GCM,
          },
        );
        return 'ok';
      } catch (e) {
        if (e instanceof webpush.WebPushError && (e.statusCode === 404 || e.statusCode === 410))
          return 'gone';
        console.error('push send failed', (e as Error).message);
        return 'failed';
      }
    },
  };
}

/**
 * VAPID from env (secrets, #120 decision 1): all three set and well formed, else null (push off). The public key is
 * a 65-byte P-256 point and the private key 32 bytes, both base64url.
 */
export function vapidFromEnv(
  env: Readonly<Record<string, string | undefined>>,
): VapidConfig | null {
  const publicKey = env['VAPID_PUBLIC_KEY']?.trim() ?? '';
  const privateKey = env['VAPID_PRIVATE_KEY']?.trim() ?? '';
  const subject = env['VAPID_SUBJECT']?.trim() ?? '';
  const b64url = (s: string, bytes: number): boolean =>
    /^[A-Za-z0-9_-]+$/.test(s) && Buffer.from(s, 'base64url').length === bytes;
  if (!b64url(publicKey, 65) || !b64url(privateKey, 32)) return null;
  if (!/^(mailto:|https:\/\/)\S+$/.test(subject)) return null;
  return { publicKey, privateKey, subject };
}
