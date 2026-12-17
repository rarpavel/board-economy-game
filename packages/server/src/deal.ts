/**
 * The deal at the start of a match (engine-draft v9 §3–§4.1; spec §12 D122, К4, D53): config, settings and the
 * random parts of SYS_START, drawn with the room's randomness.
 */
import { createRulesetConfig } from '@rollisle/engine';
import type {
  CellIndex,
  GroupId,
  RoomSettings,
  RulesetConfig,
  SeatId,
  SystemAction,
} from '@rollisle/engine';
import { defaultSettings, type Rng } from '@rollisle/bots';
import { defaultLimitMin } from '@rollisle/protocol';
import { shuffle } from './random.ts';

export type StartPayload = Omit<Extract<SystemAction, { type: 'SYS_START' }>, 'seq' | 'by'>;

/** D122 defaults live in the protocol, next to the bounds of the host's limit setting. */
export { defaultLimitMin };

export interface MatchSetup {
  readonly config: RulesetConfig;
  readonly settings: RoomSettings;
}

/** Host settings before the start (D122); unset = default. */
export interface HostSettings {
  readonly limitMin?: number | undefined;
  readonly stepSec?: number | undefined;
  readonly calmPace?: boolean | undefined;
}

/** D122 first auction: at least 20 s (D61; the player's match history is not known yet, so every match). */
export const FIRST_AUCTION_SEC = 20;

export function matchSetup(seats: number, host: HostSettings = {}): MatchSetup {
  const limitMin = host.limitMin ?? defaultLimitMin(seats);
  const base = defaultSettings(limitMin);
  const k = host.calmPace === true ? 2 : 1;
  const settings: RoomSettings = {
    ...base,
    turnTimerSec: (host.stepSec ?? base.turnTimerSec) * k,
    auctionSec: base.auctionSec * k,
    firstAuctionSec: FIRST_AUCTION_SEC * k,
    rolePickSec: base.rolePickSec * k,
    tradeTtlSec: base.tradeTtlSec * k,
    debtTimerSec: base.debtTimerSec * k,
  };
  return { config: createRulesetConfig(limitMin, seats), settings };
}

/** К4, D53: on 5 players one property per seat, from 5 different groups. */
function startObjects(config: RulesetConfig, rng: Rng): Partial<Record<SeatId, CellIndex>> {
  const groups = shuffle(rng, Object.keys(config.groups) as GroupId[]).slice(0, 5);
  const out: Partial<Record<SeatId, CellIndex>> = {};
  groups.forEach((g, seat) => {
    const cells: CellIndex[] = [];
    config.board.forEach((d, i) => {
      if (d.kind === 'property' && d.group === g) cells.push(i);
    });
    out[seat as SeatId] = cells[rng.int(cells.length)] as CellIndex;
  });
  return out;
}

export function dealStart(setup: MatchSetup, seatOrder: readonly string[], rng: Rng): StartPayload {
  const { config, settings } = setup;
  return {
    type: 'SYS_START',
    config,
    settings,
    seatOrder,
    deckOrder: shuffle(
      rng,
      config.deck.map((c) => c.id),
    ),
    globalMiniOrder: shuffle(rng, config.globalMiniDeck),
    ...(seatOrder.length === 5 ? { startObjects: startObjects(config, rng) } : {}),
  };
}
