/**
 * Bot API (spec v9 §12, D163; issue #36). A bot sees what its seat's client sees (the projection, engine-draft §7)
 * plus the ruleset config and the basic options of the decision it is asked for. It answers with a client intent;
 * the room fills in seq, seat, dice and spare randomness exactly as for a human (ADR 0003).
 */
import type { OfferId, ProjectedState, RulesetConfig, SeatId } from '@rollisle/engine';
import type { ClientIntent } from '@rollisle/protocol';

export type { ClientIntent };

export type BotLevel = 'easy' | 'intermediate' | 'medium' | 'expert';

/** Characters of the expert bot (spec §25 З901): the way it plays, never what it may see or do. */
export type BotStyle = 'cautious' | 'trader' | 'builder';

/** What the room waits for from one seat. */
export type Decision =
  | { readonly kind: 'rolePick' }
  /** The seat's own turn. In preRoll and postRoll the bot may manage property before it rolls or ends the turn. */
  | { readonly kind: 'turn'; readonly phase: 'preRoll' | 'awaitBuy' | 'postRoll' }
  | { readonly kind: 'auction' }
  | { readonly kind: 'debt' }
  | { readonly kind: 'cardChoice' }
  | { readonly kind: 'tradeReply'; readonly offerId: OfferId };

/** Who sits at the table besides bots (D120, К6). Newcomers are humans in their first matches. */
export interface Table {
  readonly humans: readonly SeatId[];
  readonly newcomers: readonly SeatId[];
  /**
   * «Перша гра» (spec §25 З5): easy bots leave the cheapest group to the newcomers, so the first match shows building.
   * Absent = false.
   */
  readonly firstGame?: boolean;
}

/** Injected randomness. The room passes a source backed by crypto.randomInt (AGENTS.md); tests pass a seeded one. */
export interface Rng {
  /** Uniform integer in [0, n), n ≥ 1. */
  int(n: number): number;
  /**
   * Only the fixed dice of a daily challenge have it (spec §25 З1020): the next draws belong to this moment of the
   * match, whatever was drawn before. A live source has none, so nothing changes for it.
   */
  readonly at?: (moment: string) => void;
}

export interface BotInput {
  readonly view: ProjectedState;
  readonly config: RulesetConfig;
  readonly seat: SeatId;
  readonly decision: Decision;
  /**
   * The decision's basic options, each legal right now, never empty. The first one is the safe default (roll, end
   * the turn, pass, decline, reject, pay or the card's timeout option).
   */
  readonly legal: readonly ClientIntent[];
  /** Whether the engine would accept this intent from this seat now. Uses only what the seat may see. */
  readonly isLegal: (intent: ClientIntent) => boolean;
  readonly table: Table;
  readonly rng: Rng;
}

/**
 * One bot plays one seat for one match. `decide` returns an intent that `isLegal` accepts. It may keep memory of
 * its own past choices (a person remembers what they offered); given the same inputs, memory and rng draws it
 * returns the same intent.
 */
export interface Bot {
  readonly level: BotLevel;
  /** The expert bot's character; the other levels have none. */
  readonly style?: BotStyle;
  decide(input: BotInput): ClientIntent;
}
