/** Aggregates bot matches into the calibration report of issue #39 (D214, D248, D251). */
import type { RoleId } from '@rollisle/engine';
import type { MatchRun } from './match.ts';
import { ROLE_IDS } from './match.ts';

export interface Report {
  readonly matches: number;
  readonly players: number;
  /** Wins by seat, share of matches. */
  readonly seatWinShare: readonly number[];
  /** Wins ÷ appearances × players: 1.0 = fair (spec §11 role index). */
  readonly roleIndex: Readonly<Partial<Record<RoleId, number>>>;
  /** Wins ÷ appearances × players per bot kind. */
  readonly botIndex: Readonly<Record<string, number>>;
  readonly botWinShare: Readonly<Record<string, number>>;
  readonly rounds: { readonly mean: number; readonly min: number; readonly max: number };
  readonly clockMin: { readonly mean: number; readonly max: number };
  readonly realMin: { readonly mean: number; readonly max: number };
  readonly endReasons: Readonly<Record<string, number>>;
  /** Timeouts before the first roll ÷ turns (D54, D114, D248). */
  readonly timeoutShare: number;
  /** Turns the room finished with defaults ÷ turns (D219, D251). */
  readonly defaultTurnShare: number;
  readonly emergencyShare: number;
  readonly botErrors: number;
  readonly rejections: number;
}

function stats(xs: readonly number[]): { mean: number; min: number; max: number } {
  if (xs.length === 0) return { mean: 0, min: 0, max: 0 };
  return {
    mean: xs.reduce((a, b) => a + b, 0) / xs.length,
    min: Math.min(...xs),
    max: Math.max(...xs),
  };
}

/** `kinds[m][seat]` names the bot of each seat in match m (e.g. 'medium', 'exploiter'). */
export function summarize(
  runs: readonly MatchRun[],
  kinds: readonly (readonly string[])[],
): Report {
  const n = runs[0]?.state.seats.length ?? 0;
  const seatWins = Array.from({ length: n }, () => 0);
  const roleWins: Partial<Record<RoleId, number>> = {};
  const roleSeen: Partial<Record<RoleId, number>> = {};
  const botWins: Record<string, number> = {};
  const botSeen: Record<string, number> = {};
  const reasons: Record<string, number> = {};
  let turns = 0;
  let timeouts = 0;
  let defaults = 0;
  let emergencies = 0;
  runs.forEach((r, m) => {
    const winner = r.state.result?.ranking[0];
    const reason = r.state.result?.reason ?? 'unfinished';
    reasons[reason] = (reasons[reason] ?? 0) + 1;
    if (r.state.emergency) emergencies += 1;
    r.state.seats.forEach((p, i) => {
      const kind = kinds[m]?.[i] ?? 'bot';
      botSeen[kind] = (botSeen[kind] ?? 0) + 1;
      if (p.role !== null) roleSeen[p.role] = (roleSeen[p.role] ?? 0) + 1;
      if (i !== winner) return;
      seatWins[i] = (seatWins[i] ?? 0) + 1;
      botWins[kind] = (botWins[kind] ?? 0) + 1;
      if (p.role !== null) roleWins[p.role] = (roleWins[p.role] ?? 0) + 1;
    });
    for (const t of r.seats) {
      turns += t.turns;
      timeouts += t.timeoutTurns;
      defaults += t.defaultTurns;
    }
  });
  const roleIndex: Partial<Record<RoleId, number>> = {};
  for (const role of ROLE_IDS) {
    const seen = roleSeen[role] ?? 0;
    if (seen > 0) roleIndex[role] = ((roleWins[role] ?? 0) / seen) * n;
  }
  const botIndex: Record<string, number> = {};
  const botWinShare: Record<string, number> = {};
  for (const [k, seen] of Object.entries(botSeen)) {
    botIndex[k] = ((botWins[k] ?? 0) / seen) * n;
    botWinShare[k] = (botWins[k] ?? 0) / runs.length;
  }
  const clock = stats(runs.map((r) => r.clockSec / 60));
  const real = stats(runs.map((r) => r.realSec / 60));
  return {
    matches: runs.length,
    players: n,
    seatWinShare: seatWins.map((w) => w / Math.max(1, runs.length)),
    roleIndex,
    botIndex,
    botWinShare,
    rounds: stats(runs.map((r) => r.state.round)),
    clockMin: { mean: clock.mean, max: clock.max },
    realMin: { mean: real.mean, max: real.max },
    endReasons: reasons,
    timeoutShare: timeouts / Math.max(1, turns),
    defaultTurnShare: defaults / Math.max(1, turns),
    emergencyShare: emergencies / Math.max(1, runs.length),
    botErrors: runs.reduce((a, r) => a + r.botErrors.length, 0),
    rejections: runs.reduce((a, r) => a + r.rejections.length, 0),
  };
}

const pct = (x: number): string => `${(100 * x).toFixed(1)}%`;
const num = (x: number): string => x.toFixed(2);

export function formatReport(r: Report, title: string): string {
  const lines = [
    `=== ${title}: ${r.players} players, ${r.matches} matches ===`,
    `wins by seat: ${r.seatWinShare.map(pct).join(' / ')}`,
    `wins by bot: ${Object.entries(r.botWinShare)
      .map(([k, v]) => `${k} ${pct(v)} (index ${num(r.botIndex[k] ?? 0)})`)
      .join(', ')}`,
    `role index (1.00 = fair): ${Object.entries(r.roleIndex)
      .map(([k, v]) => `${k} ${num(v)}`)
      .join(', ')}`,
    `rounds: mean ${r.rounds.mean.toFixed(1)} (min ${r.rounds.min}, max ${r.rounds.max})`,
    `match clock: mean ${r.clockMin.mean.toFixed(1)} min; real time: mean ${r.realMin.mean.toFixed(1)}, max ${r.realMin.max.toFixed(1)} min`,
    `end: ${Object.entries(r.endReasons)
      .map(([k, v]) => `${k} ${v}`)
      .join(', ')}; emergency ${pct(r.emergencyShare)}`,
    `turn timeouts before the first roll: ${pct(r.timeoutShare)}; turns finished by defaults: ${pct(r.defaultTurnShare)}`,
    `bot errors ${r.botErrors}, engine rejections ${r.rejections}`,
  ];
  return lines.join('\n');
}
