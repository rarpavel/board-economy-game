/** Spec §25 З1000: the device goes to another person of the same match: nothing kept for the one before stays. */
import type { ServerMessage } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import { applyMessage, emptySession, type RoomSession } from './session.ts';

const welcome = (seat: number | null, matchId = 'device-m'): ServerMessage =>
  ({ type: 'welcome', matchId, seat, config: {} }) as unknown as ServerMessage;
const used = (seat: number): RoomSession => ({
  ...applyMessage(emptySession('device-m'), welcome(seat)),
  closedOffers: { t1: 'declined' } as unknown as RoomSession['closedOffers'],
  sentOffers: { c1: {} } as unknown as RoomSession['sentOffers'],
  lastRejection: { code: 'NO_CASH' } as unknown as RoomSession['lastRejection'],
  hint: {} as unknown as RoomSession['hint'],
});

describe('a welcome of another seat', () => {
  it.each([1, null])('to seat %s: offers, refusals and hints of the one before go', (seat) => {
    const s = applyMessage(used(0), welcome(seat));
    expect(s.welcome?.seat).toBe(seat);
    expect(s).toMatchObject({ closedOffers: {}, sentOffers: {}, lastRejection: null, hint: null });
  });

  it('the same seat again (a reconnection) keeps them', () => {
    const was = used(0);
    const s = applyMessage(was, welcome(0));
    expect(s.sentOffers).toBe(was.sentOffers);
    expect(s.closedOffers).toBe(was.closedOffers);
  });
});
