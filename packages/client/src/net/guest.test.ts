/** Spec #69 §4, §5: the guest token lives behind TokenStore; joins carry it and recover once from a 401. */
import { describe, expect, it } from 'vitest';
import { guestToken, withGuest } from './guest.ts';
import { WebTokenStore, type TokenStore } from './token-store.ts';

class MemoryStorage implements Storage {
  private readonly m = new Map<string, string>();
  get length(): number {
    return this.m.size;
  }
  clear(): void {
    this.m.clear();
  }
  getItem(k: string): string | null {
    return this.m.get(k) ?? null;
  }
  key(i: number): string | null {
    return [...this.m.keys()][i] ?? null;
  }
  removeItem(k: string): void {
    this.m.delete(k);
  }
  setItem(k: string, v: string): void {
    this.m.set(k, v);
  }
}

/** A fake sign-in endpoint that hands out tok-1, tok-2, … and records the calls. */
function fakeAuth(status = 200): { fetch: typeof fetch; calls: string[] } {
  const calls: string[] = [];
  let n = 0;
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push(`${init?.method ?? 'GET'} ${String(url)}`);
    n += 1;
    return new Response(JSON.stringify({ token: `tok-${n}`, user: { id: `u${n}` } }), { status });
  }) as typeof fetch;
  return { fetch: f, calls };
}

describe('WebTokenStore', () => {
  it('keeps the token across instances on the same storage (a reload keeps the guest)', async () => {
    const storage = new MemoryStorage();
    const a = new WebTokenStore(storage);
    expect(await a.get()).toBeNull();
    await a.set('abc');
    expect(await new WebTokenStore(storage).get()).toBe('abc');
    await a.clear();
    expect(await new WebTokenStore(storage).get()).toBeNull();
  });

  it('a blocked storage keeps the guest for this page only, without an error', async () => {
    const blocked = new MemoryStorage();
    blocked.getItem = () => {
      throw new Error('SecurityError');
    };
    blocked.setItem = () => {
      throw new Error('SecurityError');
    };
    const s = new WebTokenStore(blocked);
    await s.set('x');
    expect(await s.get()).toBe('x');
    expect(await new WebTokenStore(blocked).get()).toBeNull();
  });
});

describe('guestToken', () => {
  it('first launch signs in anonymously and stores the token; later calls reuse it', async () => {
    const store: TokenStore = new WebTokenStore(new MemoryStorage());
    const auth = fakeAuth();
    expect(await guestToken('http://srv', store, auth.fetch)).toBe('tok-1');
    expect(await guestToken('http://srv', store, auth.fetch)).toBe('tok-1');
    expect(auth.calls).toEqual(['POST http://srv/api/auth/sign-in/anonymous']);
    expect(await store.get()).toBe('tok-1');
  });

  it('two joins at once make one guest', async () => {
    const store = new WebTokenStore(new MemoryStorage());
    const auth = fakeAuth();
    const [a, b] = await Promise.all([
      guestToken('http://srv', store, auth.fetch),
      guestToken('http://srv', store, auth.fetch),
    ]);
    expect([a, b]).toEqual(['tok-1', 'tok-1']);
    expect(auth.calls).toHaveLength(1);
  });

  it('a refused sign-in throws with the HTTP status and stores nothing', async () => {
    const store = new WebTokenStore(new MemoryStorage());
    await expect(guestToken('/game', store, fakeAuth(429).fetch)).rejects.toMatchObject({
      code: 429,
    });
    expect(await store.get()).toBeNull();
  });
});

describe('withGuest', () => {
  it('passes the token to the join', async () => {
    const store = new WebTokenStore(new MemoryStorage());
    const seen: string[] = [];
    const r = await withGuest(
      'http://srv',
      store,
      async (t) => (seen.push(t), 'ok'),
      fakeAuth().fetch,
    );
    expect(r).toBe('ok');
    expect(seen).toEqual(['tok-1']);
  });

  it('a 401 drops the token, makes a new guest once and retries', async () => {
    const store = new WebTokenStore(new MemoryStorage());
    await store.set('stale');
    const auth = fakeAuth();
    const seen: string[] = [];
    const join = async (t: string): Promise<string> => {
      seen.push(t);
      if (t === 'stale') throw Object.assign(new Error('invalid session'), { code: 401 });
      return t;
    };
    expect(await withGuest('http://srv', store, join, auth.fetch)).toBe('tok-1');
    expect(seen).toEqual(['stale', 'tok-1']);
    expect(await store.get()).toBe('tok-1');
  });

  it('other refusals pass through and keep the token', async () => {
    const store = new WebTokenStore(new MemoryStorage());
    await store.set('mine');
    const full = Object.assign(new Error('room is full'), { code: 403 });
    await expect(
      withGuest('http://srv', store, async () => Promise.reject(full), fakeAuth().fetch),
    ).rejects.toBe(full);
    expect(await store.get()).toBe('mine');
  });
});
