/** Spec §25 З970: whose moves the advice may speak of: the player's own, not the room's nor a stand-in's. */
import { randomUUID } from 'node:crypto';
import type { SeatId, Viewer } from '@rollisle/engine';
import { ClientActionId } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import { botActionId, isBotActionId } from '../bot-action-id.ts';
import { playOut } from '../play-out.test-util.ts';
import { ownMoves, viewerAt } from './match-replay.ts';

const whole = (seat: SeatId): ((seq: number) => Viewer) => viewerAt(seat, null, null);

describe('own moves of a replay (З970)', () => {
  it('are the moves that came from the player, and no one else’s', () => {
    const { journal } = playOut(31);
    const own = ownMoves(journal, 1, whole(1), 0);
    expect(own.length).toBeGreaterThan(10);
    for (const seq of own) expect(journal[seq - 1]?.action.by).toBe(1);
    const others = ownMoves(journal, 0, whole(0), 0);
    expect(own.filter((seq) => others.includes(seq))).toEqual([]);
  });

  it('leave out what the room did when the time ran out', () => {
    const { journal } = playOut(31, 4, 400, 0);
    const own = new Set(ownMoves(journal, 0, whole(0), 0));
    const timeouts = journal.filter((e) => e.action.type === 'SYS_TIMEOUT');
    expect(timeouts.length).toBeGreaterThan(0);
    expect(timeouts.some((e) => own.has(e.seq))).toBe(false);
  });

  it('leave out the moves of the bot in the player’s place', () => {
    const journal = playOut(5).journal.map((e) =>
      e.seq % 2 === 0 && e.clientActionId !== undefined
        ? { ...e, clientActionId: botActionId() }
        : e,
    );
    const own = ownMoves(journal, 0, whole(0), 3);
    expect(own.length).toBeGreaterThan(0);
    expect(own.every((seq) => seq % 2 === 1)).toBe(true);
  });

  it('are none when a bot played some turns and an older journal does not say which', () => {
    expect(ownMoves(playOut(5).journal, 0, whole(0), 3)).toEqual([]);
  });

  it('leave out the part of the match the player did not play', () => {
    const { journal } = playOut(5);
    const all = ownMoves(journal, 0, whole(0), 0);
    const middle = all[Math.floor(all.length / 2)] ?? 0;
    const late = ownMoves(journal, 0, viewerAt(0, middle, null), 0);
    expect(late.length).toBeLessThan(all.length);
    expect(late.length).toBeGreaterThan(0);
    expect(all.slice(-late.length)).toEqual(late);
  });

  it('a bot’s id is a uuid of its own version', () => {
    expect(ClientActionId.safeParse(botActionId()).success).toBe(true);
    expect(isBotActionId(botActionId())).toBe(true);
    expect(isBotActionId(randomUUID())).toBe(false);
  });
});
