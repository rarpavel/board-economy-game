/**
 * Nick change (#94 decision 5): «Інший» asks the server for a new generated nick, or the player types one. The server
 * normalises and checks it (1–16 characters, denylist) and limits changes to 20 an hour.
 */
export type NickResult =
  | { readonly ok: true; readonly nick: string }
  | { readonly ok: false; readonly error: 'invalid' | 'denied' | 'locked' | 'rate' | 'failed' };

export async function changeNick(
  endpoint: string,
  token: string,
  request: { readonly reroll: true } | { readonly nick: string },
  locale: string,
  fetchFn: typeof fetch = fetch,
): Promise<NickResult> {
  let res: Response;
  try {
    res = await fetchFn(`${endpoint}/api/profile/nick`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'Accept-Language': locale,
      },
      body: JSON.stringify(request),
    });
  } catch {
    return { ok: false, error: 'failed' };
  }
  const body = (await res.json().catch(() => null)) as { nick?: unknown; error?: unknown } | null;
  if (res.ok) {
    const nick = body?.nick;
    return typeof nick === 'string' && nick.length > 0 && nick.length <= 64
      ? { ok: true, nick }
      : { ok: false, error: 'failed' };
  }
  if (res.status === 429) return { ok: false, error: 'rate' };
  // D313: moderation fixed the nick for a while; a generated one still works.
  if (res.status === 403 && body?.error === 'locked') return { ok: false, error: 'locked' };
  if (res.status === 400 && body?.error === 'denied') return { ok: false, error: 'denied' };
  if (res.status === 400) return { ok: false, error: 'invalid' };
  return { ok: false, error: 'failed' };
}
