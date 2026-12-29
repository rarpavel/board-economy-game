/**
 * The calendar of «Випробування дня» (spec §25 З1020): plays the table of every place with the very dice of its day and
 * keeps the first draw that is neither hopeless nor trivial. Run: `pnpm --filter @rollisle/bots daily` prints the string
 * for `ATTEMPTS` (packages/protocol/src/daily.ts); `daily check` plays the calendar as it is.
 */
import {
  CALENDAR,
  diceSeed,
  drawTable,
  fixedDice,
  seedAt,
  type DailySeed,
} from '@rollisle/protocol/daily';
import type { ChallengeTable } from '@rollisle/protocol/challenges';
import { BOTS_CONFIG } from '../config.ts';
import type { Bot, Rng } from '../types.ts';
import { person, playTable, type ChallengeRate, type Person } from './challenges.ts';
import { seededRng } from './rng.ts';

/** One decision in this many is a slip: the day must forgive some, not hang on one perfect line of play. */
const SLIP = 6;

/**
 * The person with luck of their own (the table's dice are fixed): two runs differ only by what the person does. The
 * one who plays for the goal also slips now and then.
 */
function withOwnLuck(base: Bot, rng: Rng, slips: boolean): Bot {
  return {
    level: base.level,
    decide(input) {
      if (slips && rng.int(SLIP) === 0) {
        const any = input.legal[rng.int(input.legal.length)];
        if (any !== undefined && any.type !== 'DECLARE_BANKRUPTCY') return any;
      }
      return base.decide({ ...input, rng });
    },
  };
}

/**
 * With the dice fixed one way of playing always ends the same, so «plays for the goal» is many people: each run keeps
 * other sums in hand.
 */
function dayPerson(kind: Person, table: ChallengeTable, rng: Rng): Bot {
  if (kind !== 'thoughtful') return withOwnLuck(person(kind, table), rng, false);
  const habits = { buyReserve: 100 + 50 * rng.int(9), buildReserve: 40 + 40 * rng.int(6) };
  return withOwnLuck(person(kind, table, habits), rng, true);
}

export function playDay(seed: DailySeed, kind: Person, matches: number, from = 0): ChallengeRate {
  const table = drawTable(seed);
  return playTable(table, matches, (i) => ({
    you: dayPerson(kind, table, seededRng(7919 * (from + i) + 13)),
    rng: fixedDice(diceSeed(seed)),
  }));
}

/** Runs of each person a place is judged by. */
const RUNS = 30;
const AGAIN = 40;
/** Where the people of the second look start, and those of `daily check`. */
const SECOND_LOOK = 1000;
const CHECK = 5000;

/** What a day must be: won by most who play for the goal, seldom by anyone else, not at once, within 10 minutes. */
export function fits(seed: DailySeed): boolean {
  // Most draws fall here, so the first look is short.
  if (playDay(seed, 'thoughtful', 6).won < 2 || playDay(seed, 'newbie', 6).won > 5) return false;
  const goal = playDay(seed, 'thoughtful', RUNS);
  return (
    goal.won >= RUNS * 0.4 &&
    goal.round10 >= 30 &&
    goal.sec <= 10 * 60 &&
    playDay(seed, 'newbie', RUNS).won <= RUNS * 0.6 &&
    playDay(seed, 'lucky', RUNS).won <= RUNS * 0.05 &&
    // The first of many draws to pass may have been lucky with its people: others must agree.
    playDay(seed, 'thoughtful', AGAIN, SECOND_LOOK).won >= AGAIN * 0.3 &&
    playDay(seed, 'lucky', AGAIN, SECOND_LOOK).won <= AGAIN * 0.1
  );
}

/** Two base-36 digits hold more; a place that needs so many has a table that rarely works. */
const DRAWS = 200;

export function firstFit(place: number): number {
  for (let attempt = 0; attempt < DRAWS; attempt++) if (fits({ place, attempt })) return attempt;
  throw new Error(`place ${place}: none of ${DRAWS} draws fits`);
}

const PEOPLE: readonly Person[] = ['thoughtful', 'newbie', 'lucky'];

/** `daily [part of]` prints the digits of every `of`-th place from `part`; `daily check [part of]` plays them anew. */
if (process.argv[1]?.endsWith('daily.ts') === true) {
  const args = process.argv.slice(2);
  const check = args[0] === 'check';
  const [part = 0, of = 1] = args.slice(check ? 1 : 0).map(Number);
  console.log(`bots ${BOTS_CONFIG.version}, places ${part} + ${of}k`);
  for (let place = part; place < CALENDAR; place += of) {
    if (!check) {
      console.log(`${place} ${firstFit(place).toString(36).padStart(2, '0')}`);
      continue;
    }
    // Other people than the ones the place was chosen by.
    const seed = seedAt(place);
    const rates = PEOPLE.map((k) => playDay(seed, k, 40, CHECK));
    const share = rates.map((r) => String(Math.round((100 * r.won) / 40)).padStart(3));
    console.log(
      `${place} ${drawTable(seed).goal.kind} ${share.join(' ')} ${(rates[0]?.round10 ?? 0) / 10} ${rates[0]?.sec}`,
    );
  }
}
