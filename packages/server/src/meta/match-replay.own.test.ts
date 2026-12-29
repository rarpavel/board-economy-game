/** Spec §25 З970: whose moves the advice may speak of: the player's own, not the room's nor a stand-in's. */
import type { SeatId, Viewer } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { playOut } from '../play-out.test-util.ts';
import { ownMoves, viewerAt } from './match-replay.ts';

const whole = (seat: SeatId): ((seq: number) => Viewer) => viewerAt(seat, null, null);

describe('own moves of a replay (З970)', () => {
  it('are the moves that came from the player, and no one else’s', () => {
    const { journal } = playOut(31);
    const own = ownMoves(journal, 1, whole(1));
    expect(own.length).toBeGreaterThan(10);
    for (const seq of own) expect(journal[seq - 1]?.action.by).toBe(1);
    const others = ownMoves(journal, 0, whole(0));
    expect(own.filter((seq) => others.includes(seq))).toEqual([]);
  });

  it('leave out what the room did when the time ran out', () => {
    const { journal } = playOut(31, 4, 400, 0);
    const own = new Set(ownMoves(journal, 0, whole(0)));
    const timeouts = journal.filter((e) => e.action.type === 'SYS_TIMEOUT');
    expect(timeouts.length).toBeGreaterThan(0);
    expect(timeouts.some((e) => own.has(e.seq))).toBe(false);
  });

  it('leave out a move without a client action id: a stand-in made it', () => {
    const journal = playOut(5).journal.map((e) => ({ ...e, clientActionId: undefined }));
    expect(ownMoves(journal, 0, whole(0))).toEqual([]);
  });

  it('leave out the part of the match the player did not play', () => {
    const { journal } = playOut(5);
    const all = ownMoves(journal, 0, whole(0));
    const middle = all[Math.floor(all.length / 2)] ?? 0;
    const late = ownMoves(journal, 0, viewerAt(0, middle, null));
    expect(late.length).toBeLessThan(all.length);
    expect(late.length).toBeGreaterThan(0);
    expect(all.slice(-late.length)).toEqual(late);
  });
});
