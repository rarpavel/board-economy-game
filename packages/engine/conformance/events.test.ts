/**
 * Domain events on the committed golden journals (#151, D84): every accepted step's money events explain the cash
 * change, payloads are integer JSON, and no viewer's projected events carry hidden data.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { checkEventProjection, checkEvents, viewersOf } from '../fuzz/event-checks.ts';
import { reduce } from '../src/reduce.ts';
import type { DomainEventType } from '../src/types/events.ts';
import type { MatchState } from '../src/types/state.ts';
import { toEngineAction, type GoldenEntry } from './reference.ts';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'golden');

const files = readdirSync(DIR)
  .filter((f) => f.endsWith('.jsonl.gz'))
  .sort();

describe('domain events on golden journals', () => {
  const seenTypes = new Set<DomainEventType>();

  it.each(files)('%s', (file) => {
    const lines = gunzipSync(readFileSync(join(DIR, file)))
      .toString('utf8')
      .split('\n')
      .filter((l) => l.length > 0)
      .map((l) => JSON.parse(l) as unknown);
    let s: MatchState | null = null;
    for (const e of lines.slice(1, -1) as GoldenEntry[]) {
      if (!e.ok) continue;
      const r = reduce(s as MatchState, toEngineAction(e.action));
      expect(r.ok, `seq ${e.seq}`).toBe(true);
      if (!r.ok) return;
      try {
        checkEvents(s, r.state, r.events);
        for (const v of viewersOf(r.state)) checkEventProjection(r.state, r.events, v);
      } catch (err) {
        throw new Error(`${file} seq ${e.seq}: ${String(err)}`, { cause: err });
      }
      for (const ev of r.events) seenTypes.add(ev.type);
      s = r.state;
    }
  });

  it('the golden corpus exercises the main event kinds', () => {
    for (const t of [
      'ROLES_RESOLVED',
      'TURN_STARTED',
      'DICE_ROLLED',
      'MOVED',
      'MONEY',
      'PROPERTY_BOUGHT',
      'AUCTION_OPENED',
      'BID_PLACED',
      'AUCTION_CLOSED',
      'UPGRADE_BUILT',
      'CARD_DRAWN',
      'CARD_RESOLVED',
      'DEBT_OPENED',
      'BANKRUPT',
      'MATCH_ENDED',
    ] as const) {
      expect(seenTypes.has(t), t).toBe(true);
    }
  });
});
