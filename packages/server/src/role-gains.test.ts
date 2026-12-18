/** «Роль: +N» (D9): the role's share of each seat's money, from the journal of a whole match. */
import type { SeatId } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { Match } from './match.ts';
import { playOut } from './play-out.test-util.ts';
import { roleGains } from './role-gains.ts';
import { seededRng } from './rng.test-util.ts';

const uuid = (n: number): string => `00000000-0000-4000-9000-${n.toString(16).padStart(12, '0')}`;

describe('roleGains', () => {
  it('gives one whole number per seat; the negotiator, whose role moves no money, gets 0', () => {
    const m = playOut(1, 5, 1500);
    const gains = roleGains(m.journal);
    expect(gains).toHaveLength(5);
    for (const g of gains) expect(Number.isInteger(g) && g >= 0).toBe(true);
    const negotiator = m.state.seats.find((s) => s.role === 'negotiator');
    expect(negotiator).toBeDefined();
    expect(gains[negotiator?.seat ?? 0]).toBe(0);
  });

  it("counts the traveler's start bonus and the logist's infrastructure rent", () => {
    const m = playOut(11, 5, 1500);
    const gains = roleGains(m.journal);
    const seatOf = (role: string): SeatId =>
      m.state.seats.find((s) => s.role === role)?.seat ?? (0 as SeatId);
    expect(m.state.seats.map((s) => s.role)).toEqual(
      expect.arrayContaining(['traveler', 'logist']),
    );
    expect(gains[seatOf('traveler')]).toBeGreaterThan(0);
    expect(gains[seatOf('logist')]).toBeGreaterThan(0);
  });

  it("counts the financier's bigger mortgage as a loan: after the redeem only the waived fee stays", () => {
    // Seed 1: seat 3 plays the financier. Find a moment it may mortgage a cell of its own.
    const full = playOut(1, 5, 1500);
    const financier = full.state.seats.find((s) => s.role === 'financier');
    expect(financier).toBeDefined();
    const seat = financier?.seat ?? (0 as SeatId);
    let checked = false;
    for (let n = 50; n < full.journal.length && !checked; n += 25) {
      const prefix = full.journal.slice(0, n);
      const m = Match.restore(prefix, null, seededRng(99));
      const cell = m.state.cells.findIndex((c) => c.owner === seat && c.mortgage === null);
      if (cell < 0) continue;
      if (!m.submit(seat, uuid(n), { type: 'MORTGAGE', cell }).ok) continue;
      const def = m.state.config.board[cell];
      const nominal =
        def?.kind === 'property'
          ? (m.state.config.groups[def.group]?.price ?? 0)
          : m.state.config.infra.price;
      const extra = Math.floor((nominal * 6000) / 10000) - Math.floor((nominal * 5000) / 10000);
      const before = roleGains(prefix)[seat] ?? 0;
      expect((roleGains(m.journal)[seat] ?? 0) - before).toBe(extra);
      // Redeemed at once: the bigger principal goes back and only the waived 10% fee stays.
      if (!m.submit(seat, uuid(n + 1), { type: 'REDEEM', cell }).ok) continue;
      const fee = Math.ceil((nominal * m.state.config.redeemFeeBp) / 10000);
      expect((roleGains(m.journal)[seat] ?? 0) - before).toBe(fee);
      checked = true;
    }
    expect(checked).toBe(true);
  });

  it('tells the same numbers again from the same journal (a restored room)', () => {
    const m = playOut(2, 4, 1500);
    expect(roleGains([...m.journal])).toEqual(roleGains(m.journal));
  });
});
