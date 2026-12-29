/**
 * «Профіль → Вигляд» (issue 112 decision 4, D182, issue 116 decision 4): what the player owns (`GET /api/items`) and wears
 * (`GET|PUT /api/profile/appearance`). Level rewards are granted by the server; nothing here decides ownership.
 */
import { APPEARANCE_SLOTS, type AppearanceSlot } from '@rollisle/skins';

export type Appearance = Partial<Record<AppearanceSlot, string>>;

export interface Wardrobe {
  readonly owned: readonly string[];
  readonly appearance: Appearance;
  /** Purchases refunded in the last 30 days and not owned again (scenario audit g6 H2-H1). */
  readonly refunded?: readonly string[];
}

const ID = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;

function parseAppearance(v: unknown): Appearance | null {
  if (typeof v !== 'object' || v === null) return null;
  const out: Appearance = {};
  for (const slot of APPEARANCE_SLOTS) {
    const id = (v as Record<string, unknown>)[slot];
    if (typeof id === 'string' && ID.test(id)) out[slot] = id;
  }
  return out;
}

async function getJson(
  fetchFn: typeof fetch,
  url: string,
  token: string,
): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetchFn(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return null;
    return (await res.json().catch(() => null)) as Record<string, unknown> | null;
  } catch {
    return null;
  }
}

function refundedOf(items: Record<string, unknown> | null): string[] {
  const refunded = items?.['refunded'];
  return Array.isArray(refunded)
    ? refunded.filter((id): id is string => typeof id === 'string' && ID.test(id))
    : [];
}

/** Purchases refunded lately (З1040: the hub says so too); empty when the server does not answer. */
export async function loadRefunded(
  endpoint: string,
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<string[]> {
  return refundedOf(await getJson(fetchFn, `${endpoint}/api/items`, token));
}

/** Null when the server does not answer (no connection, or no database behind it). */
export async function loadWardrobe(
  endpoint: string,
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<Wardrobe | null> {
  const [items, worn] = await Promise.all([
    getJson(fetchFn, `${endpoint}/api/items`, token),
    getJson(fetchFn, `${endpoint}/api/profile/appearance`, token),
  ]);
  const owned = items?.['owned'];
  const appearance = parseAppearance(worn?.['appearance']);
  if (!Array.isArray(owned) || appearance === null) return null;
  const back = refundedOf(items);
  return {
    owned: owned.filter((id): id is string => typeof id === 'string' && ID.test(id)),
    appearance,
    // Only when there is one: the wardrobe of most players keeps its old shape.
    ...(back.length > 0 ? { refunded: back } : {}),
  };
}

export type EquipResult =
  | { readonly ok: true; readonly appearance: Appearance }
  | { readonly ok: false; readonly error: 'notOwned' | 'failed' };

/** `itemId` null puts the slot back to the standard look. */
export async function equipItem(
  endpoint: string,
  token: string,
  slot: AppearanceSlot,
  itemId: string | null,
  fetchFn: typeof fetch = fetch,
): Promise<EquipResult> {
  try {
    const res = await fetchFn(`${endpoint}/api/profile/appearance`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ slot, itemId }),
    });
    if (res.status === 403) return { ok: false, error: 'notOwned' };
    if (!res.ok) return { ok: false, error: 'failed' };
    const body = (await res.json().catch(() => null)) as { appearance?: unknown } | null;
    const appearance = parseAppearance(body?.appearance);
    return appearance === null ? { ok: false, error: 'failed' } : { ok: true, appearance };
  } catch {
    return { ok: false, error: 'failed' };
  }
}
