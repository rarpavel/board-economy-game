/**
 * D92 integrity of a built pack (#77 decision 6): SHA-256 of every output file and of the manifest, Ed25519
 * signature of the manifest hash. Node only (build, CI, server); the client verifies with WebCrypto.
 */
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
  verify,
  type KeyObject,
} from 'node:crypto';
import { SkinManifest } from '../manifest.ts';

export function sha256Hex(data: Uint8Array | string): string {
  return createHash('sha256').update(data).digest('hex');
}

/** The hashed text: the manifest JSON without `integrity`, as the build writes it (key order kept). */
export function manifestDigest(manifest: Record<string, unknown>): string {
  const rest = { ...manifest };
  delete rest['integrity'];
  return sha256Hex(JSON.stringify(rest));
}

/** `SKIN_SIGNING_KEY`: base64 of an Ed25519 private key in PKCS#8 DER. */
export function privateKeyFromBase64(b64: string): KeyObject {
  const key = createPrivateKey({ key: Buffer.from(b64, 'base64'), format: 'der', type: 'pkcs8' });
  if (key.asymmetricKeyType !== 'ed25519')
    throw new Error('SKIN_SIGNING_KEY is not an Ed25519 key');
  return key;
}

/** Public keys travel as base64 of the raw 32 bytes (what WebCrypto `importKey('raw')` takes). */
export function publicKeyToBase64(key: KeyObject): string {
  const jwk = key.export({ format: 'jwk' });
  if (jwk.x === undefined) throw new Error('not an Ed25519 public key');
  return Buffer.from(jwk.x, 'base64url').toString('base64');
}

export function publicKeyFromBase64(b64: string): KeyObject {
  const raw = Buffer.from(b64, 'base64');
  if (raw.length !== 32) throw new Error('Ed25519 public key must be 32 bytes');
  return createPublicKey({
    key: { kty: 'OKP', crv: 'Ed25519', x: raw.toString('base64url') },
    format: 'jwk',
  });
}

/** A throwaway key pair for PR CI and local builds (#77 decision 6). */
export function throwawayKeys(): { privateKey: KeyObject; publicKey: string } {
  const pair = generateKeyPairSync('ed25519');
  return { privateKey: pair.privateKey, publicKey: publicKeyToBase64(pair.publicKey) };
}

export function signDigest(digestHex: string, key: KeyObject): string {
  return sign(null, Buffer.from(digestHex, 'hex'), key).toString('base64');
}

/**
 * Problems with a built manifest and its files; empty = verified. `readFile` gets a path under the pack's dist
 * directory and returns its bytes, or null when the file is missing.
 */
export function integrityProblems(
  manifest: Record<string, unknown>,
  publicKeyB64: string,
  readFile: (path: string) => Uint8Array | null,
): string[] {
  // Paths and fields are trusted only after the schema check (OutputPath forbids `..`).
  const parsed = SkinManifest.safeParse(manifest);
  if (!parsed.success) return ['manifest does not match the schema'];
  const { integrity, output } = parsed.data;
  if (integrity === undefined) return ['manifest has no integrity block'];
  const digest = manifestDigest(manifest);
  const problems: string[] = [];
  if (integrity.sha256 !== digest) problems.push('manifest hash does not match its content');
  const ok = verify(
    null,
    Buffer.from(digest, 'hex'),
    publicKeyFromBase64(publicKeyB64),
    Buffer.from(integrity.signature, 'base64'),
  );
  if (!ok) problems.push('signature does not verify with the public key');
  for (const [path, f] of Object.entries(output?.files ?? {})) {
    const bytes = readFile(path);
    if (bytes === null) problems.push(`missing file ${path}`);
    else if (bytes.length !== f.bytes || sha256Hex(bytes) !== f.sha256)
      problems.push(`file ${path} does not match its hash`);
  }
  return problems;
}
