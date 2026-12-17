/**
 * Moving a guest session to another browser (#94 decision 6, D131): the old device asks for a 6-character code
 * (10 minutes, one use), the new one claims it and gets a token of the same guest; the old session is revoked.
 */
import { ROOM_CODE_ALPHABET } from '@rollisle/protocol';
import { tokenOf } from './guest.ts';

export const TRANSFER_CODE_LENGTH = 6;

export type TransferResult =
  | { readonly ok: true; readonly code: string; readonly expiresAt: number }
  /** `ended`: this session is gone (its code was claimed elsewhere, or it expired). */
  | { readonly ok: false; readonly error: 'ended' | 'rate' | 'failed' };

export type ClaimResult =
  | { readonly ok: true; readonly token: string }
  | { readonly ok: false; readonly error: 'notFound' | 'rate' | 'failed' };

const CODE = new RegExp(`^[${ROOM_CODE_ALPHABET}]{${TRANSFER_CODE_LENGTH}}$`);

/** What the player typed, as the server reads it: no spaces or dashes, upper case. Null if it cannot be a code. */
export function normalizeTransferCode(input: string): string | null {
  const code = input.replace(/[\s-]/g, '').toUpperCase();
  return CODE.test(code) ? code : null;
}

async function post(
  fetchFn: typeof fetch,
  url: string,
  headers: Record<string, string>,
  body: unknown,
): Promise<{ status: number; body: Record<string, unknown> | null } | null> {
  try {
    const res = await fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    return { status: res.status, body: json };
  } catch {
    return null;
  }
}

export async function requestTransferCode(
  endpoint: string,
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<TransferResult> {
  const res = await post(
    fetchFn,
    `${endpoint}/api/session/transfer`,
    { Authorization: `Bearer ${token}` },
    {},
  );
  if (res === null) return { ok: false, error: 'failed' };
  if (res.status === 429) return { ok: false, error: 'rate' };
  if (res.status === 401) return { ok: false, error: 'ended' };
  const code = res.body?.['code'];
  const expiresAt = Date.parse(String(res.body?.['expiresAt']));
  if (res.status === 200 && typeof code === 'string' && CODE.test(code) && !Number.isNaN(expiresAt))
    return { ok: true, code, expiresAt };
  return { ok: false, error: 'failed' };
}

export async function claimSession(
  endpoint: string,
  code: string,
  fetchFn: typeof fetch = fetch,
): Promise<ClaimResult> {
  const res = await post(fetchFn, `${endpoint}/api/session/claim`, {}, { code });
  if (res === null) return { ok: false, error: 'failed' };
  if (res.status === 429) return { ok: false, error: 'rate' };
  if (res.status === 400 || res.status === 404) return { ok: false, error: 'notFound' };
  const token = res.status === 200 ? tokenOf(res.body) : null;
  if (token !== null) return { ok: true, token };
  return { ok: false, error: 'failed' };
}
