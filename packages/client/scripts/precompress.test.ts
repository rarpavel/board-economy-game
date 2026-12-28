/** З601: brotli copies beside the text files of a built site. */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliDecompressSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { precompress } from './precompress.ts';

it('copies text files that get smaller, in every folder, and leaves the rest', () => {
  const dir = mkdtempSync(join(tmpdir(), 'precompress-'));
  try {
    const code = 'export const a = 1;\n'.repeat(50);
    mkdirSync(join(dir, 'b', 'sha', 'assets'), { recursive: true });
    writeFileSync(join(dir, 'index.html'), code);
    writeFileSync(join(dir, 'b', 'sha', 'assets', 'app.js'), code);
    writeFileSync(join(dir, 'tiny.js'), '1');
    writeFileSync(join(dir, 'photo.webp'), code);
    expect(precompress(dir)).toBe(2);
    const copy = readFileSync(join(dir, 'b', 'sha', 'assets', 'app.js.br'));
    expect(brotliDecompressSync(copy).toString()).toBe(code);
    expect(existsSync(join(dir, 'tiny.js.br'))).toBe(false);
    expect(existsSync(join(dir, 'photo.webp.br'))).toBe(false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
