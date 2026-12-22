import type { Bot, BotInput, Table } from '@rollisle/bots';
import type { SeatId } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { dealStart, matchSetup } from './deal.ts';
import { Match } from './match.ts';
import { seededRng } from './rng.test-util.ts';
import { RoomBots } from './room-bots.ts';

/** A bot that remembers the table it was shown and then acts like the first legal option. */
function spy(seen: Table[]): Bot {
  return {
    level: 'easy',
    decide(input: BotInput) {
      seen.push(input.table);
      return input.legal[0] as BotInput['legal'][number];
    },
  };
}

function tableSeen(firstGame: boolean): Table | undefined {
  const rng = seededRng(7);
  const m = Match.start(dealStart(matchSetup(2), ['human-0', 'bot-0'], rng), rng);
  const human = m.state.seats.find((s) => s.playerRef === 'human-0')?.seat as SeatId;
  const bot = m.state.seats.find((s) => s.playerRef === 'bot-0')?.seat as SeatId;
  const seen: Table[] = [];
  const bots = new RoomBots(new Map([[bot, spy(seen)]]), [human], 0, () => null, 0, firstGame);
  bots.sync(m.state, 0);
  bots.due(m.state, 0, seededRng(1));
  return seen[0];
}

describe('RoomBots in «Перша гра» (D133, spec §25 З5)', () => {
  it('shows the bots its person as the newcomer of a first game', () => {
    const t = tableSeen(true);
    expect(t?.firstGame).toBe(true);
    expect(t?.newcomers).toEqual(t?.humans);
    expect(t?.newcomers.length).toBe(1);
  });

  it('elsewhere nobody is a newcomer to the bots, as before', () => {
    const t = tableSeen(false);
    expect(t?.firstGame).toBeUndefined();
    expect(t?.newcomers).toEqual([]);
  });
});
