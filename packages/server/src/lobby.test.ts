import { describe, expect, it } from 'vitest';
import { seededRng } from './rng.test-util.ts';
import { hashToken, Lobby } from './lobby.ts';

describe('Lobby (D86)', () => {
  it('fills the lowest free slot and refuses a full room', () => {
    const l = new Lobby(2);
    expect(l.join()?.slot).toBe(0);
    expect(l.join()?.slot).toBe(1);
    expect(l.join()).toBeNull();
  });

  it('keeps only the hash of a seat token and finds the member by the token', () => {
    const l = new Lobby(3);
    const a = l.join();
    expect(a).not.toBeNull();
    const token = a?.seatToken ?? '';
    expect(token.length).toBeGreaterThanOrEqual(43);
    expect(l.list()[0]?.tokenHash).toBe(hashToken(token));
    expect(JSON.stringify(l.list())).not.toContain(token);
    expect(l.slotOfToken(token)).toBe(0);
    expect(l.slotOfToken('forged')).toBeNull();
  });

  it('the next member becomes host when the host leaves; the slot is free again', () => {
    const l = new Lobby(3);
    l.join();
    l.join();
    l.join();
    expect(l.host).toBe(0);
    l.leave(0);
    expect(l.host).toBe(1);
    expect(l.join()?.slot).toBe(0);
    expect(l.host).toBe(1);
  });

  it('only the host kicks, only before the start', () => {
    const l = new Lobby(3);
    l.join();
    l.join();
    expect(l.kick(1, 0)).toBe('NOT_HOST');
    expect(l.kick(0, 0)).toBe('NO_SUCH_MEMBER');
    expect(l.kick(0, 2)).toBe('NO_SUCH_MEMBER');
    expect(l.kick(0, 1)).toBeNull();
    expect(l.list().map((m) => m.slot)).toEqual([0]);
    l.join();
    l.start(0, seededRng(1));
    expect(l.kick(0, 1)).toBe('WRONG_PHASE');
  });

  it('start: host only, free seats go to bots, every participant gets one engine seat', () => {
    const l = new Lobby(4);
    l.join();
    l.join();
    expect(l.start(1, seededRng(1))).toBe('NOT_HOST');
    const t = l.start(0, seededRng(7));
    if (typeof t === 'string') throw new Error(t);
    expect(t.participants).toHaveLength(4);
    expect(t.participants.filter((p) => p.kind === 'bot')).toHaveLength(2);
    expect(new Set(t.seatOrder).size).toBe(4);
    expect([l.seatOf(0), l.seatOf(1)].sort()).toEqual(
      t.participants.flatMap((p, i) => (p.kind === 'human' ? [i] : [])).sort(),
    );
    expect(l.start(0, seededRng(1))).toBe('WRONG_PHASE');
    expect(l.join()).toBeNull();
  });

  it('after the start a member who leaves keeps the seat', () => {
    const l = new Lobby(2);
    l.join();
    l.start(0, seededRng(3));
    l.leave(0);
    expect(l.member(0)?.connected).toBe(false);
    expect(l.seatOf(0)).not.toBeNull();
  });

  it('turn order is drawn, not join order', () => {
    const orders = new Set<string>();
    for (let seed = 0; seed < 40; seed++) {
      const l = new Lobby(3);
      l.join();
      const t = l.start(0, seededRng(seed));
      if (typeof t !== 'string') orders.add(t.seatOrder.join(','));
    }
    expect(orders.size).toBeGreaterThan(1);
  });
});
