/**
 * One match in memory: engine state plus the append-only journal (spec v9 §16, D12, D82; ADR 0003 §4). Every
 * action goes through the engine reducer; the journal holds the actions exactly as applied (randomness glued in),
 * so replaying it reproduces the state without a seed.
 */
import { reduce } from '@rollisle/engine';
import type { Action, MatchState, SeatId, SystemAction } from '@rollisle/engine';
import type { StartPayload } from './deal.ts';

export interface JournalEntry {
  readonly seq: number;
  readonly actor: SeatId | 'system';
  readonly clientActionId?: string;
  readonly action: Action;
}

/** Replays a journal through the engine from nothing (engine-draft §6 inv. 6). */
export function replay(journal: readonly JournalEntry[]): MatchState {
  let state = null as unknown as MatchState;
  for (const e of journal) {
    const r = reduce(state, e.action);
    if (!r.ok) throw new Error(`journal seq ${e.seq} rejected on replay: ${r.error}`);
    state = r.state;
  }
  return state;
}

export class Match {
  private current: MatchState;
  private readonly entries: JournalEntry[] = [];

  private constructor(start: StartPayload) {
    const action: SystemAction = { ...start, seq: 1, by: 'system' };
    const r = reduce(null as unknown as MatchState, action);
    if (!r.ok) throw new Error(`SYS_START rejected: ${r.error}`);
    this.current = r.state;
    this.entries.push({ seq: 1, actor: 'system', action });
  }

  static start(start: StartPayload): Match {
    return new Match(start);
  }

  get state(): MatchState {
    return this.current;
  }

  get journal(): readonly JournalEntry[] {
    return this.entries;
  }
}
