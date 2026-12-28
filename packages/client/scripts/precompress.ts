/**
 * З601: a brotli copy (`<file>.br`) beside every text file of a built site, for Caddy's `file_server { precompressed br }`
 * (deploy/playtest/Caddyfile). Made once at the image build at the highest level, about a fifth smaller than the
 * zstd and gzip Caddy makes on the fly, and no work for the server. A browser without brotli still gets those.
 * Run: `node scripts/precompress.ts <dir>`.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';

const TEXT = new Set(['.css', '.html', '.js', '.json', '.svg', '.txt', '.webmanifest']);

/** Writes the copies that are smaller than their file; returns how many. */
export function precompress(dir: string): number {
  let written = 0;
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !TEXT.has(extname(entry.name))) continue;
    const path = join(entry.parentPath, entry.name);
    const bytes = readFileSync(path);
    const small = brotliCompressSync(bytes, {
      params: {
        [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
        [constants.BROTLI_PARAM_SIZE_HINT]: bytes.length,
      },
    });
    if (small.length >= bytes.length) continue;
    writeFileSync(`${path}.br`, small);
    written += 1;
  }
  return written;
}

if (import.meta.main) {
  const dir = process.argv[2];
  if (dir === undefined) throw new Error('usage: node scripts/precompress.ts <dir>');
  const written = precompress(dir);
  if (written === 0) throw new Error(`no text files to compress in ${dir}`);
  console.log(`${written} brotli copies in ${dir}`);
}
