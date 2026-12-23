// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPack, throwawayKeys } from '@rollisle/skins/builder';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { verifiedManifest } from './verify.ts';

const UA = fileURLToPath(new URL('../../../skins/packs/ua/0.1.0', import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), 'client-skin-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe('verifiedManifest (D92)', () => {
  it('accepts the built pack with its key and refuses a changed byte or another key', async () => {
    const keys = throwawayKeys();
    const r = await buildPack(UA, tmp, keys.privateKey);
    const text = readFileSync(join(r.outDir, 'manifest.json'), 'utf8');
    expect((await verifiedManifest(text, keys.publicKey))?.id).toBe('ua');
    expect(await verifiedManifest(text.replace('Хутір', 'Хутiр'), keys.publicKey)).toBeNull();
    expect(await verifiedManifest(text, throwawayKeys().publicKey)).toBeNull();
    expect(await verifiedManifest('{', keys.publicKey)).toBeNull();
  });

  it('checks the signature without WebCrypto Ed25519 (compat audit r1 H1)', async () => {
    const keys = throwawayKeys();
    const r = await buildPack(UA, tmp, keys.privateKey);
    const text = readFileSync(join(r.outDir, 'manifest.json'), 'utf8');
    const spy = vi
      .spyOn(crypto.subtle, 'importKey')
      .mockRejectedValue(new DOMException('Unrecognized name.', 'NotSupportedError'));
    try {
      expect((await verifiedManifest(text, keys.publicKey))?.id).toBe('ua');
      expect(await verifiedManifest(text.replace('Хутір', 'Хутiр'), keys.publicKey)).toBeNull();
      expect(await verifiedManifest(text, throwawayKeys().publicKey)).toBeNull();
      expect(spy).toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});
