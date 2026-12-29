/**
 * Is the advice after a match worth following (spec §25 З970, docs/specs/970-match-advice.md)? Plays matches with
 * stand-ins for a person, asks `findAdvice` as the client does, then plays the rest of the match from the first turn an
 * advice is about, many times each way: as the person went on, and with the expert bot's move in the advised turns.
 * Run: `pnpm --filter @rollisle/bots advice [seconds] [playouts] [seed]`.
 */
import { capitalOf, project, projectEvents, reduce } from '@rollisle/engine';
import type { Action, GlobalCardId, MatchState, SeatId, SystemAction } from '@rollisle/engine';
import { findAdvice, type Advice, type AdviceFrame, type AdviceInput } from '../advice.ts';
import { BOT_LEVELS, BOT_STYLES, BOTS_CONFIG } from '../config.ts';
import { createBot } from '../create.ts';
import { createExpertBot } from '../expert.ts';
import { isLegal, legalOptions, pendingDecisions, toAction } from '../legal.ts';
import { option } from '../tactics.ts';
import type { Bot, BotInput, BotLevel, BotStyle, ClientIntent, Rng } from '../types.ts';
import { drawChance } from './chance.ts';
import { runMatch, type MatchRun } from './match.ts';
import { createNewbieBot, POST_FIRST_GAME } from './newbie.ts';
import { seededRng, shuffle } from './rng.ts';

/** Declines and passes at random what a bot would take. */
function createPicky(): Bot {
  const base = createNewbieBot({ buildPct: 50, offerPct: 30 });
  const passes = new Map<string, boolean>();
  return {
    level: 'easy',
    decide(input) {
      const { decision: d, view, rng } = input;
      if (d.kind === 'turn' && d.phase === 'awaitBuy' && rng.int(100) < 45)
        return option(input, 'DECLINE_BUY') ?? base.decide(input);
      const top = view.interrupts[view.interrupts.length - 1];
      if (d.kind === 'auction' && top?.kind === 'auction') {
        const key = `${view.turn?.turnId ?? -1}:${top.cell}`;
        const pass = passes.get(key) ?? rng.int(100) < 60;
        passes.set(key, pass);
        if (pass) return option(input, 'AUCTION_PASS') ?? base.decide(input);
      }
      return base.decide(input);
    },
  };
}

/** People as models, from one who knows no building to one who plays like the bots; never a live player. */
export const PERSONS = {
  noBuilding: () => createNewbieBot({ buildPct: 0, offerPct: 50 }),
  saver: () => createNewbieBot({ buyReserve: 400, buildPct: 20, offerPct: 20 }),
  picky: createPicky,
  casual: () => createNewbieBot({ buildPct: 50, offerPct: 40, buyReserve: 50 }),
  shy: () => createNewbieBot({ buildPct: 60, offerPct: 0, acceptTradeBp: 10000 }),
  newcomer: () => createNewbieBot(),
  hinted: () => createNewbieBot(POST_FIRST_GAME),
  asMedium: () => createBot('medium'),
  asExpert: () => createBot('expert', 'trader'),
} as const satisfies Record<string, () => Bot>;
export type Person = keyof typeof PERSONS;
export const PERSON_IDS = Object.keys(PERSONS) as Person[];

/** The replay of one seat, as the server cuts it (server/meta/match-replay.ts): a frame a turn. */
export function adviceInput(journal: readonly Action[], seat: SeatId): AdviceInput {
  const frames: AdviceFrame[] = [];
  let batches: AdviceFrame['batches'][number][] = [];
  let state = null as MatchState | null;
  let full = true;
  for (const a of journal) {
    const before = state;
    const r = reduce(before as MatchState, a);
    if (!r.ok) throw new Error(`replay: seq ${a.seq} ${a.type} rejected: ${r.error}`);
    const starts = r.events.some((e) => e.type === 'TURN_STARTED');
    const pauses = before !== null && before.turn !== null && r.state.turn === null;
    if (before !== null && (pauses || (starts && full))) {
      frames.push({ batches, state: project(before, { kind: 'seat', seat }) });
      batches = [];
    }
    if (pauses) full = false;
    else if (starts) full = true;
    state = r.state;
    batches.push({ seq: a.seq, events: projectEvents(r.events, state, { kind: 'seat', seat }) });
  }
  if (state === null) throw new Error('empty journal');
  frames.push({ batches, state: project(state, { kind: 'seat', seat }) });
  return {
    seat,
    config: state.config,
    frames,
    own: journal.filter((a) => a.by === seat).map((a) => a.seq),
  };
}

export interface AdvisedMatch {
  readonly run: MatchRun;
  readonly you: SeatId;
  readonly person: Person;
  readonly rivals: BotLevel;
  readonly styles: readonly BotStyle[];
  readonly input: AdviceInput;
  readonly advice: readonly Advice[];
}

export async function playAdvised(seed: number, who?: Person): Promise<AdvisedMatch> {
  const rng = seededRng(seed);
  const players = 2 + rng.int(4);
  const you = rng.int(players) as SeatId;
  const person = who ?? (PERSON_IDS[rng.int(PERSON_IDS.length)] as Person);
  const rivals = BOT_LEVELS[rng.int(BOT_LEVELS.length)] as BotLevel;
  const styles = shuffle(rng, BOT_STYLES);
  const run = runMatch(
    {
      players,
      limitMin: rng.int(2) === 0 ? 20 : 40,
      bots: seatBots(players, you, person, rivals, styles),
      table: { humans: [you], newcomers: [] },
      decisionSec: 3,
    },
    rng,
  );
  const input = adviceInput(run.journal, you);
  return { run, you, person, rivals, styles, input, advice: await findAdvice(input) };
}

function seatBots(
  players: number,
  you: SeatId,
  person: Person,
  rivals: BotLevel,
  styles: readonly BotStyle[],
): Bot[] {
  return Array.from({ length: players }, (_, i) =>
    i === you ? PERSONS[person]() : createBot(rivals, styles[i % styles.length]),
  );
}

/**
 * The person from the first advised turn on, up to the last. Both ways share everything but the habit itself: without
 * the advice it stays as it was in the match, with it the expert bot decides that one thing.
 */
function advised(a: Advice, m: AdvisedMatch, follow: boolean): Bot {
  const base = PERSONS[m.person]();
  const expert = createExpertBot('cautious', { leverage: false });
  const mine = m.input.frames.filter((f, i) => i >= a.frame && f.state.turn?.seat === m.you);
  const last =
    a.kind === 'lots'
      ? lotTurn(m, a.lots[a.lots.length - 1]?.cell ?? -1, a.frame)
      : (mine[a.turns - 1]?.state.turn?.turnId ?? 0);
  let asked = -1;
  const ends = (input: BotInput): ClientIntent => input.legal[0] as ClientIntent;
  return {
    level: 'easy',
    decide(input) {
      const { decision: d, view } = input;
      const turnId = view.turn?.turnId ?? 0;
      if (turnId > last) return base.decide(input);
      if (a.kind === 'build') {
        if (follow && d.kind === 'turn' && d.phase === 'postRoll') {
          const x = expert.decide(input);
          if (x.type === 'BUILD') return x;
        }
        const x = base.decide(input);
        return x.type === 'BUILD' ? ends(input) : x;
      }
      if (a.kind === 'offer') {
        const free = view.cells[a.cell]?.owner !== m.you && asked !== turnId;
        if (follow && free && d.kind === 'turn' && d.phase === 'preRoll') {
          asked = turnId;
          const x = expert.decide(input);
          if (x.type === 'TRADE_OFFER' && x.get.cells[0] === a.cell) return x;
        }
        const x = base.decide(input);
        return x.type === 'TRADE_OFFER' ? ends(input) : x;
      }
      const top = view.interrupts[view.interrupts.length - 1];
      const cell =
        d.kind === 'auction' && top?.kind === 'auction'
          ? top.cell
          : d.kind === 'turn' && d.phase === 'awaitBuy'
            ? (view.seats[m.you]?.position ?? -1)
            : -1;
      if (a.lots.some((l) => l.cell === cell)) return follow ? expert.decide(input) : ends(input);
      return base.decide(input);
    },
  };
}

function lotTurn(m: AdvisedMatch, cell: number, from: number): number {
  const at = m.input.frames.findIndex(
    (f, i) =>
      i >= from &&
      f.batches.some((b) =>
        b.events.some((e) => e.type === 'AUCTION_CLOSED' && e.payload?.['cell'] === cell),
      ),
  );
  return m.input.frames[at]?.state.turn?.turnId ?? 0;
}

const GLOBALS: readonly GlobalCardId[] = ['G1', 'G2', 'G3', 'G4', 'G5', 'G6'];

/** From `start` to the end; the decks are shuffled anew, the clock runs out in the round it did in the match. */
function playOut(
  start: MatchState,
  bots: readonly Bot[],
  you: SeatId,
  lastRound: number,
  rng: Rng,
): MatchState {
  const again = (d: MatchState['deck']): MatchState['deck'] => ({
    ...d,
    drawPile: shuffle(rng, d.drawPile),
  });
  let s: MatchState = {
    ...start,
    deck: again(start.deck),
    globalMiniDeck: again(start.globalMiniDeck),
  };
  const apply = (a: Action): void => {
    const r = reduce(s, a);
    if (!r.ok) throw new Error(`${a.type}: ${r.error}`);
    s = r.state;
  };
  let key = '';
  let repeat = 0;
  while (s.status !== 'finished') {
    const next = { seq: s.seq + 1, by: 'system' } as const;
    const pending = pendingDecisions(s);
    const top = s.interrupts[s.interrupts.length - 1];
    if (s.roundStart) {
      apply({ ...next, type: 'SYS_GLOBAL_DRAW', order: shuffle(rng, GLOBALS) } as SystemAction);
      continue;
    }
    if (!s.lastRound && s.round >= lastRound) {
      apply({ ...next, type: 'SYS_TIME_LIMIT_REACHED' });
      continue;
    }
    if (pending.length === 0) {
      const turnId = s.turn?.turnId ?? -1;
      if (top?.kind === 'auction') apply({ ...next, type: 'SYS_AUCTION_CLOSE' });
      else apply({ ...next, type: 'SYS_TIMEOUT', scope: 'debt', turnId } as SystemAction);
      continue;
    }
    const p = pending[pending[0]?.decision.kind === 'auction' ? rng.int(pending.length) : 0];
    if (p === undefined) throw new Error('nobody to act');
    const state = s;
    const input: BotInput = {
      view: project(s, { kind: 'seat', seat: p.seat }),
      config: s.config,
      seat: p.seat,
      decision: p.decision,
      legal: legalOptions(s, p.seat, p.decision),
      isLegal: (i) => isLegal(state, p.seat, i),
      table: { humans: [you], newcomers: [] },
      rng,
    };
    let intent = (bots[p.seat] as Bot).decide(input);
    const at = `${s.turn?.turnId ?? -1}:${p.seat}:${JSON.stringify(p.decision)}`;
    repeat = at === key ? repeat + 1 : 0;
    key = at;
    if (repeat > 40 || !isLegal(s, p.seat, intent)) intent = input.legal[0] as ClientIntent;
    apply(toAction(intent, p.seat, s.seq + 1, drawChance(rng, s.config)));
  }
  return s;
}

export interface Worth {
  /** Mean change of the chance to win and of the share of all capital at the end, when the advice is followed. */
  readonly win: number;
  readonly share: number;
  /** Standard error of `share`. */
  readonly shareSe: number;
}

/** Follows one advice against not following it, `playouts` times each. */
export function worthOf(m: AdvisedMatch, a: Advice, playouts: number, seed: number): Worth {
  const before = m.input.frames[a.frame - 1];
  if (before === undefined) throw new Error('no frame before the advice');
  let start = null as MatchState | null;
  for (const x of m.run.journal) {
    if (x.seq > before.state.seq) break;
    const r = reduce(start as MatchState, x);
    if (!r.ok) throw new Error(r.error);
    start = r.state;
  }
  if (start === null) throw new Error('no start');
  const from = start;
  const end = (follow: boolean, k: number): { win: number; share: number } => {
    const bots = seatBots(from.seats.length, m.you, m.person, m.rivals, m.styles);
    bots[m.you] = advised(a, m, follow);
    const lastRound = m.run.limitRound ?? m.run.state.round;
    const s = playOut(from, bots, m.you, lastRound, seededRng(seed * 1009 + k));
    const capital = s.seats.map((x) => (x.status === 'active' ? capitalOf(s, x.seat) : 0));
    const all = capital.reduce((x, y) => x + y, 0);
    return {
      win: s.result?.ranking[0] === m.you ? 1 : 0,
      share: all === 0 ? 0 : (capital[m.you] ?? 0) / all,
    };
  };
  const diffs = Array.from({ length: playouts }, (_, k) => {
    const [no, yes] = [end(false, k), end(true, k)];
    return { win: yes.win - no.win, share: yes.share - no.share };
  });
  const mean = (f: (d: (typeof diffs)[number]) => number): number =>
    diffs.reduce((x, d) => x + f(d), 0) / playouts;
  const share = mean((d) => d.share);
  const variance = mean((d) => (d.share - share) ** 2);
  return { win: mean((d) => d.win), share, shareSe: Math.sqrt(variance / playouts) };
}

function report(name: string, all: readonly Worth[]): void {
  const n = all.length;
  if (n === 0) return;
  const line = (f: (w: Worth) => number): string => {
    const m = all.reduce((x, w) => x + f(w), 0) / n;
    const se = Math.sqrt(all.reduce((x, w) => x + (f(w) - m) ** 2, 0) / n / n);
    return `${(100 * m).toFixed(1)} ± ${(196 * se).toFixed(1)}`;
  };
  const helps = all.filter((w) => w.share > 2 * w.shareSe).length;
  const harms = all.filter((w) => w.share < -2 * w.shareSe).length;
  console.log(
    `${name.padEnd(14)} n ${String(n).padStart(4)}  win ${line((w) => w.win).padStart(12)} pp  ` +
      `capital share ${line((w) => w.share).padStart(12)} pp  surely helps ${helps}, surely harms ${harms}`,
  );
}

async function main(sec: number, playouts: number, seed: number): Promise<void> {
  const until = Date.now() + 1000 * sec;
  const worth = new Map<string, Worth[]>();
  const count = new Map<Person, number[]>();
  for (let i = 0; Date.now() < until; i++) {
    const m = await playAdvised(seed * 1_000_003 + i);
    count.set(m.person, [...(count.get(m.person) ?? []), m.advice.length]);
    for (const a of m.advice) {
      const w = worthOf(m, a, playouts, seed + i);
      worth.set(a.kind, [...(worth.get(a.kind) ?? []), w]);
      if (process.env['ADVICE_JSON'] !== undefined)
        console.log(JSON.stringify({ person: m.person, rivals: m.rivals, a, w }));
    }
  }
  console.log(`bots ${BOTS_CONFIG.version}, ${playouts} playouts each way, seed ${seed}`);
  for (const [kind, all] of worth) report(kind, all);
  report('all', [...worth.values()].flat());
  for (const [person, n] of count) {
    const some = n.filter((x) => x > 0).length;
    console.log(`${person.padEnd(12)} ${n.length} matches, advice in ${some}, ${n.join('')}`);
  }
}

if (process.argv[1]?.endsWith('sim/advice.ts') === true) {
  const [sec = 60, playouts = 24, seed = 1] = process.argv.slice(2).map(Number);
  await main(sec, playouts, seed);
}
