/**
 * #77 decision 5: the first frame of a skin downloads at most 5 MB (compressed transfer size), together with the
 * client's own JS/CSS/fonts (measured by #79 and passed in). A single file over 512 KB only warns.
 */
import { brotliCompressSync, constants } from 'node:zlib';

export const FIRST_FRAME_BUDGET_BYTES = 5 * 1024 * 1024;
export const FILE_SOFT_LIMIT_BYTES = 512 * 1024;

/** What a CDN sends: already-compressed formats (WebP, WOFF2, PNG) as is, text (SVG, JSON, JS, CSS) brotli. */
export function transferSize(path: string, bytes: Uint8Array): number {
  if (/\.(webp|woff2|png|jpe?g)$/.test(path)) return bytes.length;
  return brotliCompressSync(bytes, {
    params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
  }).length;
}

export interface BudgetReport {
  readonly total: number;
  readonly limit: number;
  readonly errors: string[];
  readonly warnings: string[];
}

/** `files`: output path → transfer size of every file the first frame loads (manifest and sheets included). */
export function budgetReport(files: ReadonlyMap<string, number>, clientBytes = 0): BudgetReport {
  const limit = FIRST_FRAME_BUDGET_BYTES;
  let total = clientBytes;
  const warnings: string[] = [];
  for (const [path, size] of files) {
    total += size;
    if (size > FILE_SOFT_LIMIT_BYTES)
      warnings.push(`${path}: ${size} bytes is over the ${FILE_SOFT_LIMIT_BYTES} soft limit`);
  }
  const errors =
    total > limit
      ? [`first frame is ${total} bytes (client ${clientBytes}), over the ${limit} budget`]
      : [];
  return { total, limit, errors, warnings };
}
