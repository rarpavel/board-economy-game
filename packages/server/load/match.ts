/**
 * One match of the load test and the server's metrics, shared by the capacity steps (run.ts) and the release run
 * (release.ts).
 */
import { type HttpStats, openApp } from './hub.ts';
import { guestToken, LoadPlayer, type PlayerStats } from './player.ts';
import { parsePrometheus, type Scrape } from './report.ts';

const SEATS = 4;
export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** One scrape; empty when the server does not answer (`quiet`: expected, as for a slot that is not running). */
export async function scrape(url: string | null, quiet = false): Promise<Scrape> {
  if (url === null) return new Map();
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return parsePrometheus(await res.text());
  } catch (e) {
    if (!quiet) console.error(`metrics scrape failed: ${(e as Error).message}`);
    return new Map();
  }
}

export interface RunningMatch {
  readonly players: LoadPlayer[];
  /** Session tokens of the load clients (null = a server without auth). */
  readonly tokens: (string | null)[];
}

/** `play` = the room only (#76); `release` = the full player path around it (#127 decision 2). */
export type Scenario = 'play' | 'release';

/**
 * Two load clients (host + one by code) and two room bots; every 10th match (the first of each ten) gets a spectator.
 * A match that does not reach the table is a start failure; its sockets are closed before the error goes up.
 */
export async function startMatch(
  endpoint: string,
  n: number,
  stats: PlayerStats,
  thinkMs: readonly [number, number],
  http: HttpStats | null,
  /** Clients come back after a drop (release run); off = a drop is only counted. */
  rejoin = false,
  /** The match's time limit in minutes; left out = the room's default. */
  limitMin?: number,
): Promise<RunningMatch> {
  const players: LoadPlayer[] = [];
  const tokens: (string | null)[] = [];
  const make = async (): Promise<LoadPlayer> => {
    const token = await guestToken(endpoint, process.env['LOAD_ORIGIN'] ?? endpoint);
    if (http !== null && token !== null) await openApp(http, endpoint, token);
    const p = new LoadPlayer({ endpoint, token, thinkMs, stats, rejoin });
    players.push(p);
    tokens.push(token);
    return p;
  };
  try {
    const host = await make();
    await host.create(SEATS, limitMin);
    for (let i = 0; i < 300 && host.code === null; i++) await sleep(10);
    if (host.code === null) throw new Error('no room code');
    const guest = await make();
    await guest.join(host.code);
    host.start();
    for (let i = 0; i < 500 && !(host.started && guest.started); i++) await sleep(10);
    if (!host.started || !guest.started || host.matchId === null)
      throw new Error('match did not start');
    if (n % 10 === 0) await (await make()).spectate(host.matchId);
    return { players, tokens };
  } catch (e) {
    await Promise.all(players.map((p) => p.leave()));
    throw e;
  }
}

/**
 * Waits until the matches of the previous step are gone (left matches play on with bots until everyone is away for
 * ALL_GONE_MS), so they do not load the next step. Gives up after 5 min and says so.
 */
export async function drained(metricsUrls: readonly string[]): Promise<void> {
  for (let i = 0; i < 60; i++) {
    // A slot that does not answer runs no matches (the second slot before a deploy).
    const active = await Promise.all(
      metricsUrls.map(async (u) => (await scrape(u, true)).get('matches_active') ?? 0),
    );
    if (active.every((n) => n === 0)) return;
    await sleep(5_000);
  }
  console.error('matches of the previous step still active after 5 min; starting anyway');
}
