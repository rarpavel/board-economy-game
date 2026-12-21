/**
 * The one timing table of the client motion (#88). A copy of table `T` and `hopTotal` of motion prototype v3.1
 * (https://claude.ai/artifact/CFBCiXRXducyCpPHi3dFp9), the timing reference (AGENTS.md Gotchas), so the design system
 * «Motion» tokens and the code read the same numbers. Durations are in ms; `k` multiplies pauses. Every tween in
 * `motion/` reads its duration from here: no numeric `duration:` literal elsewhere (timing.test.ts greps for it).
 *
 * Timer durations are not here: they come from the server table (D154, D236) and never change with the mode.
 */

/** «Звичайні», «Швидкі», «Менше руху», «Без анімацій» (spec D173; modes in the settings are #89). */
export type MotionMode = 'normal' | 'fast' | 'reduced' | 'none';

export interface ModeTiming {
  readonly dice: number;
  readonly buy: number;
  readonly build: number;
  readonly rent: number;
  readonly card: number;
  /** Camera move. */
  readonly cam: number;
  /** Pause factor. */
  readonly k: number;
}

export const TIMING: Readonly<Record<MotionMode, ModeTiming>> = {
  normal: { dice: 900, buy: 500, build: 600, rent: 700, card: 400, cam: 420, k: 1 },
  fast: { dice: 300, buy: 200, build: 250, rent: 250, card: 200, cam: 160, k: 0.4 },
  reduced: { dice: 200, buy: 200, build: 200, rent: 200, card: 200, cam: 0, k: 0.6 },
  none: { dice: 0, buy: 0, build: 0, rent: 0, card: 0, cam: 0, k: 0.5 },
};

/** Token move of n cells: 350 + 110·n within 500–1500 ms; fast 140 + 44·n within 200–600; no hops otherwise. */
export function hopTotal(n: number, mode: MotionMode): number {
  const cells = Math.abs(n);
  if (mode === 'normal') return Math.min(1500, Math.max(500, 350 + 110 * cells));
  if (mode === 'fast') return Math.min(600, Math.max(200, 140 + 44 * cells));
  return 0;
}

/** Others' turns play at ×0.7 of the time, with the camera not zooming (prototype «Чужий хід»). */
export const OTHERS_FACTOR = 0.7;

/** Landing squash after the last hop (prototype `move`: 260 ms, ease back-out). */
export const LANDING_MS = 260;

/** Share of a hop spent rising; the rest falls onto the next cell (prototype keyframes 0.45 / 0.85). */
export const HOP_RISE = 0.45;
/** Lift of a hop and of the last, higher hop, in board pixels (prototype 18 / 28 on its 720 px stage). */
export const HOP_LIFT = 10;
export const HOP_LIFT_LAST = 16;
/**
 * Island plan I-M2 (island audit 3 H3): a hop never rises less than this many CSS px, so it still reads in a phone's
 * overview where the board is small; the lift grows by at most HOP_LIFT_MAX_GAIN for that.
 */
export const HOP_LIFT_MIN_CSS = 9;
export const HOP_LIFT_MAX_GAIN = 1.6;
/** Island plan I-M2: specks of dust where a token lands. */
export const LAND_DUST = 4;

/** Skip: the board shows the final state within this time (#88 decision 5). */
export const SKIP_WITHIN_MS = 600;

/** Longest frame the motion clock takes in one step, so a stalled tab does not jump every timeline to its end. */
export const MAX_FRAME_MS = 100;

/** Camera zoom of an own turn: in once, out once (prototype `camTo(…, 1.6)`, spec §13 «Камера», D28). */
export const ZOOM = 1.6;
/** Camera lag behind its target: a critically damped spring settling within this time (D4 «Для рушія»). */
export const CAMERA_LAG_MS = 120;

/** One capital component counting up on the results screen (prototype `roll`: at least 450 ms). */
export const COUNT_UP_MS = 450;

/** The dice sum stays readable at least this long from its appearance (motion-engine-requirements item 5). */
export const SUM_HOLD_MS = 600;
/** The second die lands a little after the first (prototype `d + k·70`). */
export const DIE_STAGGER_MS = 70;

/** Economy mode frame cap (spec D32). */
export const ECONOMY_FPS = 30;

/** «Швидкі»: from this many cells a visible hop covers several cells (motion-engine-requirements item 2). */
export const FAST_GROUP_FROM = 8;
export const FAST_CELLS_PER_HOP = 3;
/** Shortest visible hop. */
export const MIN_HOP_MS = 100;
/** Long moves: the camera zooms less, so the path stays in the frame (item 1). */
export const LONG_MOVE_FROM = 9;
export const ZOOM_LONG = 1.3;
/** «Менше руху»: the token fades in on its arrival cell after the camera is there (item 3). */
export const FADE_MS = 200;

/*
 * Money and buildings on the island (island fix plan I-M1, I-M3; island audit 3 C2, H1). Not in prototype table T:
 * the prototype has no coins on the board. Rent and other seat-to-seat payments fit into the `rent` slot; payments
 * to or from the bank have no slot (0 ms) and fly over the next events within the same budget.
 */
/** One coin's flight along its arc, and the delay between coins. */
export const COIN_FLIGHT_MS = 450;
export const COIN_STAGGER_MS = 35;
/** A coin never flies faster than this, however short the slot («Швидкі», catch-up ×2). */
export const COIN_FLIGHT_MIN_MS = 120;
/**
 * Coins per payment: 4 up to COINS_FEW_UNTIL, 6 from COINS_MANY_FROM, in between by the amount; «Швидкі» 3 (re-audit r2
 * island 3 M2: fewer, bigger coins read better on a phone than a swarm of dots). A small
 * payment sends fewer (re-audit r2 island 3 L3: rent 6 and rent 100 were the same 6 coins): 2 up to COINS_TINY_UNTIL,
 * 3 up to COINS_SMALL_UNTIL.
 */
export const COINS_TINY = 2;
export const COINS_TINY_UNTIL = 10;
export const COINS_SMALL = 3;
export const COINS_SMALL_UNTIL = 20;
export const COINS_FEW = 4;
export const COINS_MANY = 6;
export const COINS_FAST = 3;
export const COINS_FEW_UNTIL = 100;
export const COINS_MANY_FROM = 200;
/** A coin is at least this wide on screen, in CSS px (re-audit r2 island 3 M2). */
export const COIN_MIN_CSS = 9;
/** Two payments that start in the same frame: the second waits this long (re-audit r2 island 3 L2). */
export const COIN_OVERLAP_MS = 150;
/** Ring where the last coin lands. */
export const COIN_LAND_MS = 180;
/** «Менше руху»'s highlight of payer and payee in turn, and of a tile whose building changes. */
export const TILE_FLASH_MS = 200;
/** A tile flashing in its new owner's colour (purchase, auction), and each tile of a completed group's wave. */
export const PURCHASE_FLASH_MS = 400;
/**
 * Island plan I-M6 (island audit 3 H4): the cell a token lands on gets an outline in its player's colour for this long,
 * on every turn, so a landing on someone else's turn reads without moving the camera (D28: others' turns only highlight).
 */
export const ARRIVAL_OUTLINE_MS = 600;
/** A completed group flashes tile by tile. */
export const GROUP_WAVE_STAGGER_MS = 80;
/** Dust at a building's foot or a token's landing. */
export const DUST_MS = 420;
/** Leaving the match (BANKRUPT, SURRENDERED): the token squashes and melts. A queue slot of its own. */
export const LEAVE_MS: Readonly<Record<MotionMode, number>> = {
  normal: 400,
  fast: 200,
  reduced: 200,
  none: 0,
};
/**
 * Build (I-M3, audit 3 H1): the plot never scales; within the build slot the old stage squats (to SQUAT_SCALE_Y), then
 * the new one grows from GROW_FROM_Y with an overshoot (back.out GROW_OVERSHOOT), and a third stage's star pops in
 * last. Shares of the slot.
 */
export const BUILD_SQUAT_END = 0.2;
export const BUILD_GROW_END = 0.75;
export const SQUAT_SCALE_Y = 0.85;
export const GROW_FROM_Y = 0.3;
export const GROW_OVERSHOOT = 2.2;

/*
 * Dice on the island (island fix plan I-M4, island audit 3 H2). The tumble keeps the `dice` slot of table T.
 */
/** A tumbling die shows a new face this often, and its thrown face only in the last DICE_FINAL_MS. */
export const DICE_FACE_MS = 80;
export const DICE_FINAL_MS = 120;
/** After landing each die pops to DICE_POP_SCALE and back (a double flashes around them too). */
export const DICE_POP_MS = 220;
export const DICE_POP_SCALE = 1.18;

/*
 * Island events (island fix plan I-M7, island audit 3 H5, M6, M7).
 */
/**
 * A card move and the way to «Затримка» (JAILED): one leap instead of hops, a queue slot of its own. «Менше руху»
 * fades the token in on its cell (FADE_MS), as a move.
 */
export const LEAP_MS: Readonly<Record<MotionMode, number>> = {
  normal: 650,
  fast: 320,
  reduced: FADE_MS,
  none: 0,
};
/** Share of the leap spent rising; the fall is the rest. */
export const LEAP_RISE = 0.42;
/** Height of a leap at its top, in board px: LEAP_LIFT plus LEAP_LIFT_PER_PX of the distance. */
export const LEAP_LIFT = 34;
export const LEAP_LIFT_PER_PX = 0.18;
/** The match starts (ROLES_RESOLVED): tokens drop onto the start one after another, from DROP_LIFT px above it. */
export const DROP_MS = 300;
export const DROP_STAGGER_MS = 110;
export const DROP_LIFT = 70;
/** A global event (GLOBAL_DRAWN): rings run out from the plaza over the island, one after another. */
export const WAVE_RINGS = 3;
export const WAVE_STAGGER_MS = 140;
export const WAVE_RING_MS = 700;
/** The end of the match (MATCH_ENDED): the camera goes to the winner's token, rings in their colour pulse around it. */
export const FINALE_RINGS = 3;
export const FINALE_STAGGER_MS = 260;
export const FINALE_RING_MS = 620;

/*
 * Island ownership motion, the rest of line М-а (island plan I-M1, I-M3 with I-T2/I-T3; audit 3 C2, H1).
 */
/** A bought cell's flag runs up its pole, the cloth unfolding with an overshoot. */
export const FLAG_RAISE_MS = 420;
/** A lost cell's flag (bankruptcy, surrender, trade) slides down its pole and fades. */
export const FLAG_LOWER_MS = 480;
/** A purchase played before the state that draws its flag waits this long for it. */
export const FLAG_WAIT_MS = 1000;
/** Mortgage and redemption: the tile flashes grey (honey on redemption) and a ring pops at the lock's spot. */
export const MORTGAGE_FLASH_MS = 400;
/** A third stage's light: rings of honey around the building when its star pops in. */
export const CROWN_RINGS = 2;
export const CROWN_RING_MS = 600;
export const CROWN_STAGGER_MS = 160;

/*
 * Money in the HUD (redesign G1, game-feel audit C2 steps 1–3): the cash counts to its new value, a signed delta
 * floats up next to it and the number pulses. Coins from the board land on it first (island plan I-M1, `coinTarget`).
 */
/** Counting to the new cash: up to CASH_COUNT_BIG_FROM over CASH_COUNT_MS, more over CASH_COUNT_BIG_MS («Швидкі» × k). */
export const CASH_COUNT_MS = 400;
export const CASH_COUNT_BIG_MS = 700;
export const CASH_COUNT_BIG_FROM = 200;
/** A new cash waits this long for the board to start playing it; a state the board never plays then shows quietly. */
export const CASH_WAIT_MS = 1500;
/** The floating delta's life (its CSS keyframes run as long); then it is taken away, also where keyframes are off. */
export const CASH_DELTA_MS = 900;
