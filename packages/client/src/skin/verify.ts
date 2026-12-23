/**
 * D92 / #77 decision 6 in the browser: a skin manifest is used only if its hash matches its content and the Ed25519
 * signature verifies with the public key. WebCrypto (no Node APIs); browsers without WebCrypto Ed25519 (Safari < 17,
 * Chrome < 137, Firefox < 129, Samsung < 30) check the same signature with @noble/ed25519, loaded only for them
 * (compat audit r1 H1: the skin was silently dropped, the board had no names or prices). Never accepted unchecked.
 */
import { SkinManifest } from '@rollisle/skins';
import { retryImport } from '../app/retryImport.ts';

function hex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function bytesOf(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** The parsed manifest when `text` verifies with `publicKeyB64` (raw 32 bytes, base64); otherwise null. */
export async function verifiedManifest(
  text: string,
  publicKeyB64: string,
): Promise<SkinManifest | null> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  const parsed = SkinManifest.safeParse(raw);
  if (!parsed.success || parsed.data.integrity === undefined) return null;
  const rest = { ...(raw as Record<string, unknown>) };
  delete rest['integrity'];
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify(rest)),
  );
  if (hex(digest) !== parsed.data.integrity.sha256) return null;
  try {
    const ok = await ed25519Verify(
      bytesOf(parsed.data.integrity.signature),
      new Uint8Array(digest),
      bytesOf(publicKeyB64),
    );
    return ok ? parsed.data : null;
  } catch {
    return null;
  }
}

async function ed25519Verify(
  signature: Uint8Array<ArrayBuffer>,
  message: Uint8Array<ArrayBuffer>,
  publicKey: Uint8Array<ArrayBuffer>,
): Promise<boolean> {
  let key: CryptoKey;
  try {
    key = await crypto.subtle.importKey('raw', publicKey, 'Ed25519', false, ['verify']);
  } catch {
    // No Ed25519 in this browser's WebCrypto (or a malformed key, which fails here too).
    // Compat audit r2 N2: a dropped request for this chunk tries again (where the browser fetches it again).
    const ed = await retryImport(() => import('@noble/ed25519'));
    return ed.verifyAsync(signature, message, publicKey, { zip215: false });
  }
  return crypto.subtle.verify('Ed25519', key, signature, message);
}
