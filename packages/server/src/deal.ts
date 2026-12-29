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
import { defaultLimitMin, learningLimitMin } from '@rollisle/protocol';
import { shuffle } from './random.ts';
import { POST_ZAPAS_MS, type RoomTiming } from './timers.ts';

export type StartPayload = Omit<Extract<SystemAction, { type: 'SYS_START' }>, 'seq' | 'by'>;

/** D122 defaults live in the protocol, next to the bounds of the host's limit setting. */
export { defaultLimitMin };

export interface MatchSetup {
  readonly config: RulesetConfig;
  readonly settings: RoomSettings;
  /** Room-only timing (#66): «Запас», turn budget, tempos. */
  readonly timing: RoomTiming;
}

/** Host settings before the start (D122); unset = default (of «Навчальний темп» when it is on). */
export interface HostSettings {
  readonly limitMin?: number | undefined;
  readonly stepSec?: number | undefined;
  /** D27: 0–180 s. */
  readonly reserveSec?: number | undefined;
  readonly calmPace?: boolean | undefined;
  /** Р4-К3, D143: «Навчальний темп» (switched on by the room for a new player, #68). */
  readonly learningPace?: boolean | undefined;
  /** Р6-К5: «Без таймерів», solo with bots only (#68 validates it). */
  readonly noTimers?: boolean | undefined;
}

/**
 * Р4-К3, Р6-К7: «Навчальний темп» values. Limit, step and reserve are its defaults, which the host may change (D143);
 * the rest apply whenever it is on.
 */
export const LEARNING = {
  stepSec: 60,
  reserveSec: 120,
  auctionSec: 15,
  debtSec: 60,
  tradeTtlSec: 45,
  rolePickSec: 20,
} as const;

/**
 * Test knob (ROLE_PICK_MIN_SEC, main.ts): the role pick lasts at least this long, s. The client's e2e tests pick a role
 * on software-drawn pages: on a slow CI runner the board alone takes most of the 10 s (nightly of 29.12, issue 341).
 * 0 in production: the pick keeps its D122 time.
 */
export const rolePickFloor = { sec: 0 };

/** D122 first auction: at least 20 s (D61; the player's match history is not known yet, so every match). */
export const FIRST_AUCTION_SEC = 20;

/**
 * Settings of SYS_START and the room's timing (D122, D178, Р4-К3, Р6-К5). «Спокійний темп» doubles the step, auction,
 * role pick, debt, offers and the bank, not the reserve; «Навчальний» and «Спокійний» together don't stack: each
 * value is the larger of the two (#66 rule 1).
 */
/** The host-editable values with their defaults filled in (D122; learning defaults while it is on, D143). */
export function resolveHost(
  seats: number,
  host: HostSettings,
): { limitMin: number; stepSec: number; reserveSec: number } {
  const learning = host.learningPace === true;
  const limitMin = host.limitMin ?? (learning ? learningLimitMin(seats) : defaultLimitMin(seats));
  const base = defaultSettings(limitMin);
  return {
    limitMin,
    stepSec: host.stepSec ?? (learning ? LEARNING.stepSec : base.turnTimerSec),
    reserveSec: host.reserveSec ?? (learning ? LEARNING.reserveSec : base.reserveSec),
  };
}

export function matchSetup(seats: number, host: HostSettings = {}): MatchSetup {
  const learning = host.learningPace === true;
  const calm = host.calmPace === true;
  const { limitMin, reserveSec } = resolveHost(seats, host);
  const base = defaultSettings(limitMin);
  const k = calm ? 2 : 1;
  const pick = (normal: number, learned: number): number =>
    Math.max(normal * k, learning ? learned : 0);
  const stepSec = host.stepSec ?? base.turnTimerSec;
  const settings: RoomSettings = {
    ...base,
    turnTimerSec: pick(stepSec, host.stepSec ?? LEARNING.stepSec),
    reserveSec,
    auctionSec: pick(base.auctionSec, LEARNING.auctionSec),
    // D122/D61 «перший аукціон ≥ 20 с» wins over the learning 15 s: a newcomer's first auction is the slowest one.
    firstAuctionSec: pick(FIRST_AUCTION_SEC, LEARNING.auctionSec),
    rolePickSec: Math.max(pick(base.rolePickSec, LEARNING.rolePickSec), rolePickFloor.sec),
    tradeTtlSec: pick(base.tradeTtlSec, LEARNING.tradeTtlSec),
    debtTimerSec: pick(base.debtTimerSec, LEARNING.debtSec),
  };
  const slowTempo = learning || calm;
  const timing: RoomTiming = {
    reserveMs: reserveSec * 1000,
    bankMs: Math.floor((limitMin * 60_000) / (2 * seats)) * (slowTempo ? 2 : 1),
    postZapasMs: POST_ZAPAS_MS * (slowTempo ? 2 : 1),
    learning,
    calm,
    noTimers: host.noTimers === true,
    personalSlow: [],
    // D224: ×2 of the values without a tempo, or the tempo's own value when it is already larger.
    slowStepMs: Math.max(settings.turnTimerSec, 2 * stepSec) * 1000,
    slowReserveMs: Math.max(reserveSec, 2 * (host.reserveSec ?? base.reserveSec)) * 1000,
  };
  return { config: createRulesetConfig(limitMin, seats), settings, timing };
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
