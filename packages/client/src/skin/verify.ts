/**
 * D92 / #77 decision 6 in the browser: a skin manifest is used only if its hash matches its content and the Ed25519
 * signature verifies with the public key. WebCrypto only (no Node APIs).
 */
import { SkinManifest } from '@rollisle/skins';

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
    const key = await crypto.subtle.importKey('raw', bytesOf(publicKeyB64), 'Ed25519', false, [
      'verify',
    ]);
    const ok = await crypto.subtle.verify(
      'Ed25519',
      key,
      bytesOf(parsed.data.integrity.signature),
      new Uint8Array(digest),
    );
    return ok ? parsed.data : null;
  } catch {
    return null;
  }
}
